// Final evaluation seed, part 1: database records (Seed List rows that need no payment).
//
//   node --env-file=.env dist/evaluation/evaluation.seed.js --date 2026-12-12 \
//     --secrets <file> --accounts-out <file> [--with-money] [--apply]
//
// Safety:
// - Dry run by default: it only reports what it would do. Pass --apply to write.
// - Never deletes anything. Each record it creates is tagged with its Seed List ID (evalSeedId).
//   Running it again finds its records by that tag and restores the seeded values (the "reset").
// - If a record it did not create already uses the same key (an email, an airline code, a room
//   number...), it stops before writing anything for that row.
// - Money rows (airlines, flights, rooms, airline moderators) run only with --with-money, after the
//   platform currency has been switched.
// - Passwords: one shared password for all evaluation accounts, kept in the --secrets file
//   (created with a random password if missing). It is never printed.

import 'reflect-metadata';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import * as fs from 'fs';
import { Connection, createConnection, Model, Types } from 'mongoose';
import { Airline, AirlineSchema } from '../airlines/schemas/airline.schema';
import { Airport, AirportSchema } from '../airports/schemas/airport.schema';
import { AuditLog, AuditLogSchema } from '../audit-logs/schemas/audit-log.schema';
import { Comment, CommentSchema } from '../blog/schemas/comment.schema';
import { Like, LikeSchema } from '../blog/schemas/like.schema';
import { Post, PostSchema } from '../blog/schemas/post.schema';
import { Flight, FlightSchema } from '../flights/schemas/flight.schema';
import { Hotel, HotelSchema } from '../hotels/schemas/hotel.schema';
import { RoomAvailability, RoomAvailabilitySchema } from '../hotels/schemas/room-availability.schema';
import { Room, RoomSchema } from '../hotels/schemas/room.schema';
import { Activity, ActivitySchema } from '../itineraries/schemas/activity.schema';
import { BudgetEntry, BudgetEntrySchema } from '../itineraries/schemas/budget-entry.schema';
import { ItineraryDay, ItineraryDaySchema } from '../itineraries/schemas/itinerary-day.schema';
import { Itinerary, ItinerarySchema } from '../itineraries/schemas/itinerary.schema';
import { TransportCost, TransportCostSchema } from '../itineraries/schemas/transport-cost.schema';
import { City, CitySchema } from '../reference-data/schemas/city.schema';
import { Country, CountrySchema } from '../reference-data/schemas/country.schema';
import { Report, ReportSchema } from '../reports/schemas/report.schema';
import { ModeratorAssignment, ModeratorAssignmentSchema } from '../users/schemas/moderatorassignment.schema';
import { User, UserSchema } from '../users/schemas/user.schema';
import {
  AIRLINE_CANCELLATION_RULES,
  AIRLINES,
  AUDIT_LOGS,
  COMMENTS,
  EMPTY_SEARCH,
  FLIGHTS,
  HOTEL_CANCELLATION_TIERS,
  HOTELS,
  ITINERARIES,
  POSTS,
  REPORTS,
  ROOM_AVAILABLE_FROM,
  ROOM_AVAILABLE_TO,
  ROOMS,
  USERS,
} from './evaluation-data';

export class SeedError extends Error {}
const check = (ok: unknown, message: string): void => {
  if (!ok) throw new SeedError(message);
};

// ---------- dates ----------

const DAY = 24 * 60 * 60 * 1000;
export function parseEvaluationDate(value: string | undefined): Date {
  check(value && /^\d{4}-\d{2}-\d{2}$/.test(value), 'Pass the evaluation date as --date YYYY-MM-DD.');
  const d = new Date(`${value}T00:00:00.000Z`);
  check(!Number.isNaN(d.getTime()) && d.toISOString().startsWith(value!), `Invalid date: ${value}.`);
  return d;
}
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY);
const ymd = (d: Date) => d.toISOString().slice(0, 10);

/** UTC instant for a local wall-clock time in an IANA zone. */
export function zonedToUtc(date: string, time: string, timeZone: string): Date {
  const guess = new Date(`${date}T${time}:00.000Z`);
  const offset = (at: Date) => {
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat('en-US', {
        timeZone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit',
      }).formatToParts(at).map((p) => [p.type, p.value]),
    );
    const asUtc = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
    return asUtc - at.getTime();
  };
  const first = new Date(guess.getTime() - offset(guess));
  return new Date(guess.getTime() - offset(first));
}

// ---------- arguments ----------

export interface SeedOptions {
  date: Date;
  apply: boolean;
  withMoney: boolean;
  secretsPath: string;
  accountsOut?: string;
  idsOut?: string;
}

function readOptions(argv: string[]): SeedOptions {
  const arg = (name: string) => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const secretsPath = arg('--secrets');
  check(secretsPath, 'Pass --secrets <file>: where the shared evaluation password is kept (outside the repository).');
  return {
    date: parseEvaluationDate(arg('--date')),
    apply: argv.includes('--apply'),
    withMoney: argv.includes('--with-money'),
    secretsPath: secretsPath!,
    accountsOut: arg('--accounts-out'),
    idsOut: arg('--ids-out'),
  };
}

function loadPassword(path: string, apply: boolean): string {
  if (fs.existsSync(path)) {
    const { password } = JSON.parse(fs.readFileSync(path, 'utf8')) as { password?: string };
    check(typeof password === 'string' && password.length >= 8, `${path} has no valid "password".`);
    return password!;
  }
  // Letters and digits only, so it can be typed easily; always contains both.
  const password = `Eval${randomBytes(6).toString('hex')}9`;
  if (apply) fs.writeFileSync(path, JSON.stringify({ password }, null, 2), { mode: 0o600 });
  return password;
}

// ---------- the guarded upsert ----------

interface Counters { created: number; restored: number; planned: number; kept: number }

export class SeedWriter {
  readonly counts: Record<string, Counters> = {};
  constructor(private readonly apply: boolean) {}

  private count(model: string, key: keyof Counters) {
    (this.counts[model] ??= { created: 0, restored: 0, planned: 0, kept: 0 })[key]++;
  }

  /**
   * Finds the record tagged with seedId and restores `values`, or creates it.
   * `unique` is the record's natural key: if another record (not this seed's) already has it,
   * nothing is written and the seed stops.
   * `restore: false` keeps an existing record as it is (append-only data such as audit logs).
   * `keep` lists fields a restore must not overwrite (kept up to date by the app, e.g. review counts, uploads).
   */
  async put<T>(
    model: Model<T>,
    seedId: string,
    values: Record<string, unknown>,
    unique?: Record<string, unknown>,
    restore = true,
    keep: string[] = [],
  ): Promise<Types.ObjectId> {
    const collection = model.collection;
    const mine = await collection.findOne({ evalSeedId: seedId });
    if (unique) {
      const clash = await collection.findOne({ ...unique, evalSeedId: { $ne: seedId } });
      check(
        !clash,
        `${seedId}: an existing ${model.modelName} record (${String(clash?._id)}) already uses ${JSON.stringify(unique)} ` +
          'and was not created by this seed. Nothing was changed for it; rename it or tell me how to proceed.',
      );
    }
    const doc = new model(values);
    await doc.validate();
    const plain = doc.toObject({ depopulate: true }) as Record<string, unknown>;
    delete plain._id;
    const now = new Date();

    if (!mine) {
      if (!this.apply) {
        this.count(model.modelName, 'planned');
        return doc._id as Types.ObjectId;
      }
      await collection.insertOne({
        createdAt: now,
        updatedAt: now,
        ...plain,
        _id: doc._id,
        evalSeedId: seedId,
      } as never);
      this.count(model.modelName, 'created');
      return doc._id as Types.ObjectId;
    }
    if (restore && this.apply) {
      for (const field of keep) delete plain[field];
      await collection.updateOne({ _id: mine._id }, { $set: { updatedAt: now, ...plain } });
    }
    this.count(model.modelName, restore ? 'restored' : 'kept');
    return mine._id as Types.ObjectId;
  }
}

// ---------- the seed ----------

export async function runEvaluationSeed(connection: Connection, options: SeedOptions, log = console.log) {
  const { date: D, apply, withMoney } = options;
  const w = new SeedWriter(apply);
  const ids: Record<string, Record<string, string>> = { users: {}, hotels: {}, rooms: {}, airlines: {}, flights: {}, itineraries: {}, posts: {}, comments: {} };
  const m = {
    user: connection.model(User.name, UserSchema),
    assignment: connection.model(ModeratorAssignment.name, ModeratorAssignmentSchema),
    city: connection.model(City.name, CitySchema),
    country: connection.model(Country.name, CountrySchema),
    airport: connection.model(Airport.name, AirportSchema),
    airline: connection.model(Airline.name, AirlineSchema),
    flight: connection.model(Flight.name, FlightSchema),
    hotel: connection.model(Hotel.name, HotelSchema),
    room: connection.model(Room.name, RoomSchema),
    availability: connection.model(RoomAvailability.name, RoomAvailabilitySchema),
    itinerary: connection.model(Itinerary.name, ItinerarySchema),
    day: connection.model(ItineraryDay.name, ItineraryDaySchema),
    activity: connection.model(Activity.name, ActivitySchema),
    budget: connection.model(BudgetEntry.name, BudgetEntrySchema),
    transport: connection.model(TransportCost.name, TransportCostSchema),
    post: connection.model(Post.name, PostSchema),
    comment: connection.model(Comment.name, CommentSchema),
    like: connection.model(Like.name, LikeSchema),
    report: connection.model(Report.name, ReportSchema),
    audit: connection.model(AuditLog.name, AuditLogSchema),
  };

  // Reference data must already include the official records plus Luxor / LXR.
  const cityIds = new Map<string, Types.ObjectId>();
  for (const cityId of ['cairo', 'luxor', 'dubai']) {
    const city = await m.city.findOne({ cityId }).lean();
    check(city, `City "${cityId}" is missing. Run npm run seed:reference first.`);
    cityIds.set(cityId, city!._id as Types.ObjectId);
  }
  const egypt = await m.country.findOne({ code: 'EG' }).lean();
  check(egypt, 'Country EG is missing. Run npm run seed:reference first.');

  // Accounts
  const password = loadPassword(options.secretsPath, apply);
  const passwordHash = await bcrypt.hash(password, 10);
  const users = new Map<string, Types.ObjectId>();
  for (const u of USERS) {
    const id = await w.put(
      m.user,
      u.id,
      {
        email: u.email,
        passwordHash,
        firstName: u.firstName,
        lastName: u.lastName,
        role: u.role,
        status: u.status,
        preferences: { currency: 'EGP' },
        emailVerified: true,
        failedLoginAttempts: 0,
        lockedUntil: null,
        mustChangePassword: false,
        termsAcceptedAt: addDays(D, -30),
      },
      { email: u.email },
    );
    users.set(u.id, id);
    ids.users[u.id] = String(id);
  }
  const userId = (seedId: string) => users.get(seedId)!;

  // Hotels (no money) and their moderators
  const hotels = new Map<string, Types.ObjectId>();
  for (const h of HOTELS) {
    const id = await w.put(
      m.hotel,
      h.id,
      {
        name: h.name,
        description: h.description,
        address: h.address,
        city: cityIds.get(h.cityId),
        country: egypt!._id,
        starRating: h.starRating,
        amenities: h.amenities,
        checkInTime: '14:00',
        checkOutTime: '12:00',
        policies: { cancellationTiers: HOTEL_CANCELLATION_TIERS },
        isActive: true,
      },
      { name: h.name },
      true,
      ['averageRating', 'reviewCount', 'images'],
    );
    hotels.set(h.id, id);
    ids.hotels[h.id] = String(id);
    if (h.moderator) {
      await w.put(
        m.assignment,
        `${h.id}-moderator`,
        { moderatorId: userId(h.moderator), providerId: id, providerType: 'hotel' },
        { moderatorId: userId(h.moderator) },
      );
    }
  }

  // Money rows: only after the currency switch
  if (withMoney) {
    const airports = new Map<string, { _id: Types.ObjectId; timezone: string }>();
    for (const code of new Set(FLIGHTS.flatMap((f) => [f.from, f.to]))) {
      const airport = await m.airport.findOne({ iataCode: code }).lean();
      check(airport, `Airport ${code} is missing. Run npm run seed:reference first.`);
      airports.set(code, { _id: airport!._id as Types.ObjectId, timezone: airport!.timezone });
    }
    const airlines = new Map<string, Types.ObjectId>();
    for (const a of AIRLINES) {
      const id = await w.put(
        m.airline,
        a.id,
        {
          name: a.name,
          code: a.code,
          isActive: true,
          description: a.description,
          baggagePolicy: { extraBagPrice: a.extraBagPrice, maxExtraBagsPerPassenger: a.maxExtraBagsPerPassenger },
          cancellationPolicy: { rules: AIRLINE_CANCELLATION_RULES },
        },
        { $or: [{ code: a.code }, { name: a.name }] },
        true,
        ['logoUrl'],
      );
      airlines.set(a.id, id);
      ids.airlines[a.id] = String(id);
      await w.put(
        m.assignment,
        `${a.id}-moderator`,
        { moderatorId: userId(a.moderator), providerId: id, providerType: 'airline' },
        { moderatorId: userId(a.moderator) },
      );
    }
    for (const f of FLIGHTS) {
      const from = airports.get(f.from)!;
      const existing = await m.flight.collection.findOne({ evalSeedId: f.id });
      // A past flight stays where part 3 moved it; before that it is bookable (see bookableOffset).
      const moved = f.bookableOffset !== undefined && existing?.status === 'DEPARTED';
      const offset = f.bookableOffset !== undefined && !moved ? f.bookableOffset : f.dayOffset;
      const localDate = moved ? (existing!.departureLocalDate as string) : ymd(addDays(D, offset));
      const departureTime = moved ? (existing!.departureTime as Date) : zonedToUtc(localDate, f.departs, from.timezone);
      // Seats already taken by real bookings are kept; only the plan (route, times, prices) is restored.
      const seats = new Map(
        ((existing?.cabins as { cabinClass: string; bookedSeats: number; heldSeats: number }[] | undefined) ?? []).map(
          (c) => [c.cabinClass, c],
        ),
      );
      const flightId = await w.put(
        m.flight,
        f.id,
        {
          airline: airlines.get(f.airline),
          flightNumber: f.flightNumber,
          departureAirport: from._id,
          arrivalAirport: airports.get(f.to)!._id,
          departureTime,
          arrivalTime: new Date(departureTime.getTime() + f.minutes * 60000),
          departureLocalDate: localDate,
          status: moved || (offset < 0) ? 'DEPARTED' : 'SCHEDULED',
          cabins: f.cabins.map((c) => ({
            ...c,
            bookedSeats: seats.get(c.cabinClass)?.bookedSeats ?? 0,
            heldSeats: seats.get(c.cabinClass)?.heldSeats ?? 0,
          })),
        },
        { airline: airlines.get(f.airline), flightNumber: f.flightNumber, departureLocalDate: localDate },
      );
      ids.flights[f.id] = String(flightId);
    }
    const emptyDay = ymd(addDays(D, EMPTY_SEARCH.dayOffset));
    const emptyFlights = await m.flight.countDocuments({
      departureAirport: airports.get(EMPTY_SEARCH.from)?._id,
      arrivalAirport: (await m.airport.findOne({ iataCode: EMPTY_SEARCH.to }).lean())?._id,
      departureLocalDate: emptyDay,
    });
    log(`EMPTY: ${EMPTY_SEARCH.from} -> ${EMPTY_SEARCH.to} on ${emptyDay} has ${emptyFlights} flight(s) (must be 0).`);

    for (const r of ROOMS) {
      const hotel = hotels.get(r.hotel)!;
      const room = await w.put(
        m.room,
        r.id,
        { hotel, roomNumber: r.roomNumber, type: r.type, beds: r.beds, maxOccupancy: r.maxOccupancy, pricePerNight: r.pricePerNight, isActive: true },
        { hotel, roomNumber: r.roomNumber },
      );
      ids.rooms[r.id] = String(room);
      await w.put(m.availability, `${r.id}-available`, {
        room, hotel, type: 'available',
        startDate: addDays(D, ROOM_AVAILABLE_FROM), endDate: addDays(D, ROOM_AVAILABLE_TO), reason: '',
      });
      if (r.blocked) {
        await w.put(m.availability, `${r.id}-blocked`, {
          room, hotel, type: 'blocked',
          startDate: addDays(D, r.blocked[0]), endDate: addDays(D, r.blocked[1]), reason: 'Maintenance',
        });
      }
    }
  } else {
    log('Money rows skipped (airlines, flights, rooms, airline moderators): rerun with --with-money after the currency switch.');
  }

  // Itineraries
  const itineraries = new Map<string, Types.ObjectId>();
  for (const it of ITINERARIES) {
    const id = await w.put(m.itinerary, it.id, {
      userId: userId(it.owner),
      title: it.title,
      countryIds: it.countryIds,
      startDate: addDays(D, it.startOffset),
      visibility: it.visibility,
      isHidden: false,
    });
    itineraries.set(it.id, id);
    ids.itineraries[it.id] = String(id);
    for (const [i, day] of it.days.entries()) {
      const dayKey = `${it.id}-day${i + 1}`;
      const dayId = await w.put(m.day, dayKey, { itineraryId: id, dayNumber: i + 1, cityId: day.cityId, notes: day.notes ?? '' }, { itineraryId: id, dayNumber: i + 1 });
      for (const [j, a] of (day.activities ?? []).entries()) {
        await w.put(m.activity, `${dayKey}-activity${j + 1}`, { dayId, ...a, images: [] }, undefined, true, ['images']);
      }
      for (const [j, b] of (day.budgets ?? []).entries()) {
        await w.put(m.budget, `${dayKey}-budget${j + 1}`, { dayId, ...b });
      }
      for (const [j, t] of (day.transport ?? []).entries()) {
        await w.put(m.transport, `${dayKey}-transport${j + 1}`, { dayId, ...t });
      }
    }
  }

  // Blog: posts, comments, likes, then the stored counters
  const posts = new Map<string, Types.ObjectId>();
  for (const p of POSTS) {
    const createdAt = addDays(D, -p.createdOffset);
    const id = await w.put(m.post, p.id, {
      title: p.title,
      content: p.content,
      author: userId(p.author),
      status: p.status,
      tags: p.tags,
      images: [],
      isHidden: false,
      itinerary: null,
      createdAt,
    }, undefined, true, ['images']);
    posts.set(p.id, id);
    ids.posts[p.id] = String(id);
  }
  const comments = new Map<string, Types.ObjectId>();
  for (const [i, c] of COMMENTS.entries()) {
    const id = await w.put(m.comment, c.id, {
      post: posts.get(c.post),
      author: userId(c.author),
      text: c.text,
      isHidden: false,
      createdAt: addDays(D, -(5 - i * 0.1)),
    });
    comments.set(c.id, id);
    ids.comments[c.id] = String(id);
  }
  for (const p of POSTS) {
    for (const liker of p.likers ?? []) {
      const post = posts.get(p.id)!;
      const user = userId(liker);
      await w.put(m.like, `${p.id}-like-${liker}`, { post, user }, { post, user });
    }
  }
  if (apply) {
    // likesCount / commentsCount must match the stored likes and visible comments (BLG-09 score).
    for (const [seedId, post] of posts) {
      const [likes, visibleComments] = await Promise.all([
        m.like.countDocuments({ post }),
        m.comment.countDocuments({ post, isHidden: { $ne: true } }),
      ]);
      await m.post.collection.updateOne({ _id: post, evalSeedId: seedId }, { $set: { likesCount: likes, commentsCount: visibleComments } });
    }
  }

  // Reports and audit history
  const content = (type: string, target: string) =>
    type === 'post' ? posts.get(target) : type === 'comment' ? comments.get(target) : itineraries.get(target);
  for (const r of REPORTS) {
    const reporter = userId(r.reporter);
    const contentId = content(r.contentType, r.target);
    await w.put(
      m.report,
      r.id,
      { reporter, contentType: r.contentType, contentId, reason: r.reason, status: 'open' },
      { reporter, contentType: r.contentType, contentId },
    );
  }
  for (const a of AUDIT_LOGS) {
    await w.put(
      m.audit,
      a.id,
      {
        actorId: userId('A1'),
        action: a.action,
        targetType: a.targetType,
        targetId: String(userId(a.target)),
        createdAt: addDays(D, -a.daysAgo),
      },
      undefined,
      false, // audit logs are append-only: never changed once written
    );
  }

  // Account list for the evaluator (local file, never committed)
  if (options.accountsOut && apply) {
    const rows = USERS.map((u) => `| ${u.id} | ${u.email} | ${u.role} | ${u.status} | ${u.note} |`);
    fs.writeFileSync(
      options.accountsOut,
      [
        `# Evaluation accounts (D = ${ymd(D)})`,
        '',
        `Password for every account: \`${password}\``,
        '',
        '| Seed ID | Email | Role | Status | Use |',
        '|---|---|---|---|---|',
        ...rows,
        '',
      ].join('\n'),
      { mode: 0o600 },
    );
    log(`Account list written to ${options.accountsOut}.`);
  }

  if (options.idsOut && apply) {
    // I3c is U2's clone of I3, made through the app (POST /itineraries/:id/clone), not by this seed.
    const i3c = await m.itinerary.collection.findOne({ evalSeedId: 'I3c' });
    if (i3c) ids.itineraries.I3c = String(i3c._id);
    fs.writeFileSync(options.idsOut, JSON.stringify({ date: ymd(D), ...ids }, null, 2));
    log(`Seeded IDs written to ${options.idsOut}.`);
  }

  return w.counts;
}

async function main() {
  const options = readOptions(process.argv.slice(2));
  const uri = process.env.MONGODB_URI;
  check(uri, 'Set MONGODB_URI before seeding.');
  const connection = createConnection();
  try {
    await connection.openUri(uri!, { serverSelectionTimeoutMS: 10000 });
    console.log(`${options.apply ? 'APPLY' : 'DRY RUN (nothing is written; pass --apply to write)'} for D = ${ymd(options.date)}`);
    if (options.apply) {
      // Check every row first (clashes, validation) so a problem stops the seed before anything is written.
      await runEvaluationSeed(connection, { ...options, apply: false, accountsOut: undefined, idsOut: undefined }, () => undefined);
    }
    const counts = await runEvaluationSeed(connection, options);
    for (const [model, c] of Object.entries(counts)) {
      console.log(`${model}: ${options.apply ? `${c.created} created, ${c.restored} restored` : `${c.planned} to create, ${c.restored} to restore`}${c.kept ? `, ${c.kept} kept unchanged` : ''}`);
    }
  } finally {
    await connection.destroy();
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error(error instanceof SeedError ? error.message : `Evaluation seed failed: ${(error as Error).message}`);
    process.exitCode = 1;
  });
}
