// Final evaluation seed, part 3: finishes the bookings that part 2 created through the deployed site,
// then checks every Seed List row.
//
//   node --env-file=.env dist/evaluation/evaluation.finish.js --date 2026-12-12 --status-out <file> [--apply]
//
// - Finds each planned booking (FB1-FB7, HB1-HB6, RV1-1..11) by its user, flight / room and dates, and
//   tags it with its Seed List ID (evalSeedId). Bookings that are not part of the plan are never touched.
// - --apply only:
//     * FB6: moves flight F6 to D-10 (Departed) and the booking to Completed.
//     * HB1 and the RV1 stays: move the paid stay to its past dates and mark it Completed.
//     * REP3: reports the RV1 review by X5 (once the reviews exist).
//     * NOT1: makes sure U1 has unread booking confirmation, cancellation/refund and schedule change notifications.
// - Writes --status-out (JSON) for part 2: which bookings still need to be made, cancelled or reviewed.
// - Prints a checklist of every row (OK / TODO / PROBLEM). It never deletes anything.

import 'reflect-metadata';
import * as fs from 'fs';
import { Connection, createConnection, Types } from 'mongoose';
import { Comment, CommentSchema } from '../blog/schemas/comment.schema';
import { Like, LikeSchema } from '../blog/schemas/like.schema';
import { Post, PostSchema } from '../blog/schemas/post.schema';
import { FlightBooking, FlightBookingSchema } from '../flight-bookings/schemas/flight-booking.schema';
import { Flight, FlightSchema } from '../flights/schemas/flight.schema';
import { HotelBooking, HotelBookingSchema } from '../hotel-bookings/schemas/hotel-booking.schema';
import { Review, ReviewSchema } from '../hotel-bookings/schemas/review.schema';
import { Hotel, HotelSchema } from '../hotels/schemas/hotel.schema';
import { Airport, AirportSchema } from '../airports/schemas/airport.schema';
import { Notification, NotificationSchema } from '../notifications/schemas/notification.schema';
import { Payment, PaymentSchema } from '../payments/schemas/payment.schema';
import { Refund, RefundSchema } from '../payments/schemas/refund.schema';
import { Report, ReportSchema } from '../reports/schemas/report.schema';
import { AuditLog, AuditLogSchema } from '../audit-logs/schemas/audit-log.schema';
import { User, UserSchema } from '../users/schemas/user.schema';
import {
  FLIGHT_BOOKINGS,
  FLIGHTS,
  HOTEL_BOOKINGS,
  POSTS,
  REVIEW_REPORT,
  SeedFlightBooking,
  SeedHotelBooking,
  USERS,
} from './evaluation-data';
import { parseEvaluationDate, SeedError, zonedToUtc } from './evaluation.seed';

const DAY = 24 * 60 * 60 * 1000;
const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY);
const ymd = (d: Date) => d.toISOString().slice(0, 10);

type State = 'missing' | 'pending' | 'needs-cancel' | 'needs-finish' | 'waiting-expiry' | 'needs-review' | 'done';
interface RowStatus { state: State; bookingId?: string; status?: string }

interface Line { row: string; level: 'OK' | 'TODO' | 'PROBLEM'; text: string }

export async function runFinish(connection: Connection, D: Date, apply: boolean) {
  const m = {
    user: connection.model(User.name, UserSchema),
    flight: connection.model(Flight.name, FlightSchema),
    airport: connection.model(Airport.name, AirportSchema),
    flightBooking: connection.model(FlightBooking.name, FlightBookingSchema),
    hotel: connection.model(Hotel.name, HotelSchema),
    hotelBooking: connection.model(HotelBooking.name, HotelBookingSchema),
    review: connection.model(Review.name, ReviewSchema),
    payment: connection.model(Payment.name, PaymentSchema),
    refund: connection.model(Refund.name, RefundSchema),
    report: connection.model(Report.name, ReportSchema),
    notification: connection.model(Notification.name, NotificationSchema),
    post: connection.model(Post.name, PostSchema),
    like: connection.model(Like.name, LikeSchema),
    comment: connection.model(Comment.name, CommentSchema),
    audit: connection.model(AuditLog.name, AuditLogSchema),
  };
  const lines: Line[] = [];
  const say = (row: string, level: Line['level'], text: string) => lines.push({ row, level, text });

  const seeded = async (collection: { findOne: (f: object) => Promise<unknown> }, id: string) =>
    (await collection.findOne({ evalSeedId: id })) as ({ _id: Types.ObjectId } & Record<string, unknown>) | null;
  const idOf = async (collection: { findOne: (f: object) => Promise<unknown> }, id: string) => {
    const doc = await seeded(collection, id);
    if (!doc) throw new SeedError(`${id} has not been seeded yet: run evaluation.seed first.`);
    return doc._id;
  };
  const userIds = new Map<string, Types.ObjectId>();
  for (const u of USERS) userIds.set(u.id, await idOf(m.user.collection, u.id));
  const flightIds = new Map<string, Types.ObjectId>();
  for (const f of FLIGHTS) flightIds.set(f.id, await idOf(m.flight.collection, f.id));

  const status: Record<string, RowStatus> = {};

  // ---------- flight bookings ----------
  const flightOk: Record<string, string[]> = {
    confirmed: ['CONFIRMED'],
    cancelled: ['CANCELLED', 'CONFIRMED'],
    completed: ['COMPLETED', 'CONFIRMED'],
    expired: ['EXPIRED', 'PENDING_PAYMENT'],
  };
  async function findFlightBooking(plan: SeedFlightBooking) {
    const tagged = await m.flightBooking.collection.findOne({ evalSeedId: plan.id });
    if (tagged && flightOk[plan.outcome].includes(tagged.status as string)) return tagged;
    const candidate = await m.flightBooking.collection.findOne(
      {
        user: userIds.get(plan.user),
        outboundFlight: flightIds.get(plan.flight),
        cabinClass: plan.cabin,
        evalSeedId: { $exists: false },
        status: { $in: [...flightOk[plan.outcome], 'PENDING_PAYMENT'] },
      },
      { sort: { createdAt: -1 } },
    );
    if (candidate && apply) {
      if (tagged) await m.flightBooking.collection.updateOne({ _id: tagged._id }, { $unset: { evalSeedId: '' } });
      await m.flightBooking.collection.updateOne({ _id: candidate._id }, { $set: { evalSeedId: plan.id } });
    }
    return candidate;
  }

  for (const plan of FLIGHT_BOOKINGS) {
    const b = await findFlightBooking(plan);
    if (!b) {
      status[plan.id] = { state: 'missing' };
      say(plan.id, 'TODO', `not booked yet (${plan.user} on ${plan.flight}): run part 2`);
      continue;
    }
    const s = b.status as string;
    const base = { bookingId: String(b._id), status: s };
    if (plan.outcome === 'expired') {
      status[plan.id] = { ...base, state: s === 'EXPIRED' ? 'done' : 'waiting-expiry' };
      say(plan.id, s === 'EXPIRED' ? 'OK' : 'TODO', s === 'EXPIRED' ? 'Expired' : 'hold still pending: it expires 10 minutes after it was made');
      continue;
    }
    if (s === 'PENDING_PAYMENT') {
      status[plan.id] = { ...base, state: 'pending' };
      say(plan.id, 'TODO', 'held but not paid yet');
      continue;
    }
    if (plan.outcome === 'cancelled' && s === 'CONFIRMED') {
      status[plan.id] = { ...base, state: 'needs-cancel' };
      say(plan.id, 'TODO', 'paid; part 2 must cancel it (real refund)');
      continue;
    }
    if (plan.outcome === 'completed' && s === 'CONFIRMED') {
      if (apply) {
        // FB6: move the flight it is on into the past and complete the booking (only this booking is on F6).
        const flightPlan = FLIGHTS.find((f) => f.id === plan.flight)!;
        const flight = await m.flight.collection.findOne({ _id: flightIds.get(plan.flight) });
        const others = await m.flightBooking.collection.countDocuments({
          outboundFlight: flightIds.get(plan.flight), _id: { $ne: b._id }, status: { $in: ['CONFIRMED', 'PENDING_PAYMENT'] },
        });
        if (others > 0) {
          say(plan.id, 'PROBLEM', `${plan.flight} has ${others} other active booking(s); not moved to the past`);
          status[plan.id] = { ...base, state: 'needs-finish' };
          continue;
        }
        const from = await m.airport.findOne({ _id: flight!.departureAirport }).lean();
        const localDate = ymd(addDays(D, flightPlan.dayOffset));
        const departureTime = zonedToUtc(localDate, flightPlan.departs, from!.timezone);
        await m.flight.collection.updateOne(
          { _id: flight!._id },
          { $set: { departureLocalDate: localDate, departureTime, arrivalTime: new Date(departureTime.getTime() + flightPlan.minutes * 60000), status: 'DEPARTED', updatedAt: new Date() } },
        );
        await m.flightBooking.collection.updateOne({ _id: b._id, status: 'CONFIRMED' }, { $set: { status: 'COMPLETED', updatedAt: new Date() } });
        status[plan.id] = { ...base, status: 'COMPLETED', state: 'done' };
        say(plan.id, 'OK', `completed; ${plan.flight} moved to ${localDate} (Departed)`);
      } else {
        status[plan.id] = { ...base, state: 'needs-finish' };
        say(plan.id, 'TODO', 'paid; --apply moves it to the past');
      }
      continue;
    }
    status[plan.id] = { ...base, state: 'done' };
    say(plan.id, 'OK', s);
  }

  // ---------- hotel bookings ----------
  const hotelOk: Record<string, string[]> = flightOk;
  const roomId = async (seedId: string) => {
    const doc = await connection.collection('rooms').findOne({ evalSeedId: seedId });
    if (!doc) throw new SeedError(`Room ${seedId} has not been seeded yet: run evaluation.seed --with-money first.`);
    return doc._id;
  };
  async function findHotelBooking(plan: SeedHotelBooking) {
    const tagged = await m.hotelBooking.collection.findOne({ evalSeedId: plan.id });
    if (tagged && hotelOk[plan.outcome].includes(tagged.status as string)) return tagged;
    const candidate = await m.hotelBooking.collection.findOne(
      {
        user: userIds.get(plan.user),
        'rooms.room': await roomId(plan.room),
        checkIn: addDays(D, plan.stay[0]),
        checkOut: addDays(D, plan.stay[1]),
        evalSeedId: { $exists: false },
        status: { $in: [...hotelOk[plan.outcome], 'PENDING_PAYMENT'] },
      },
      { sort: { createdAt: -1 } },
    );
    if (candidate && apply) {
      if (tagged) await m.hotelBooking.collection.updateOne({ _id: tagged._id }, { $unset: { evalSeedId: '' } });
      await m.hotelBooking.collection.updateOne({ _id: candidate._id }, { $set: { evalSeedId: plan.id } });
    }
    return candidate;
  }

  for (const plan of HOTEL_BOOKINGS) {
    const b = await findHotelBooking(plan);
    if (!b) {
      status[plan.id] = { state: 'missing' };
      say(plan.id, 'TODO', `not booked yet (${plan.user}, room ${plan.room}, D+${plan.stay[0]} to D+${plan.stay[1]}): run part 2`);
      continue;
    }
    const s = b.status as string;
    const base = { bookingId: String(b._id), status: s };
    if (plan.outcome === 'expired') {
      status[plan.id] = { ...base, state: s === 'EXPIRED' ? 'done' : 'waiting-expiry' };
      say(plan.id, s === 'EXPIRED' ? 'OK' : 'TODO', s === 'EXPIRED' ? 'Expired' : 'hold still pending: it expires 10 minutes after it was made');
      continue;
    }
    if (s === 'PENDING_PAYMENT') {
      status[plan.id] = { ...base, state: 'pending' };
      say(plan.id, 'TODO', 'held but not paid yet');
      continue;
    }
    if (plan.outcome === 'cancelled' && s === 'CONFIRMED') {
      status[plan.id] = { ...base, state: 'needs-cancel' };
      say(plan.id, 'TODO', 'paid; part 2 must cancel it (real refund)');
      continue;
    }
    if (plan.outcome === 'completed' && s === 'CONFIRMED') {
      if (apply) {
        await m.hotelBooking.collection.updateOne(
          { _id: b._id, status: 'CONFIRMED' },
          { $set: { checkIn: addDays(D, plan.past![0]), checkOut: addDays(D, plan.past![1]), status: 'COMPLETED', updatedAt: new Date() } },
        );
        say(plan.id, 'OK', `completed; stay moved to ${ymd(addDays(D, plan.past![0]))} - ${ymd(addDays(D, plan.past![1]))}`);
      } else {
        status[plan.id] = { ...base, state: 'needs-finish' };
        say(plan.id, 'TODO', 'paid; --apply moves the stay to the past');
        continue;
      }
    }
    if (plan.outcome === 'completed' && plan.rating) {
      const review = await m.review.collection.findOne({ booking: b._id });
      status[plan.id] = { ...base, status: 'COMPLETED', state: review ? 'done' : 'needs-review' };
      say(plan.id, review ? 'OK' : 'TODO', review ? `Completed, reviewed (${review.rating})` : 'Completed; part 2 must write the review');
      continue;
    }
    status[plan.id] = { ...base, state: 'done' };
    if (s !== 'CONFIRMED' || plan.outcome !== 'completed') say(plan.id, 'OK', s);
  }

  // ---------- REP3: report on a review ----------
  const reported = status[REVIEW_REPORT.reviewOf]?.bookingId;
  const review = reported ? await m.review.collection.findOne({ booking: new Types.ObjectId(reported) }) : null;
  if (!review) {
    say(REVIEW_REPORT.id, 'TODO', `needs the ${REVIEW_REPORT.reviewOf} review first`);
  } else {
    const filter = { reporter: userIds.get(REVIEW_REPORT.reporter), contentType: 'review', contentId: review._id };
    const existing = await m.report.collection.findOne(filter);
    if (!existing && apply) {
      const doc = new m.report({ ...filter, reason: REVIEW_REPORT.reason, status: 'open' });
      await doc.validate();
      const now = new Date();
      await m.report.collection.insertOne({ ...doc.toObject(), createdAt: now, updatedAt: now, evalSeedId: REVIEW_REPORT.id } as never);
    } else if (existing && apply && existing.status !== 'open') {
      await m.report.collection.updateOne({ _id: existing._id, evalSeedId: REVIEW_REPORT.id }, { $set: { status: 'open' } });
    }
    say(REVIEW_REPORT.id, existing || apply ? 'OK' : 'TODO', existing || apply ? 'open report on the RV1 review' : 'will be created with --apply');
  }

  // ---------- NOT1: U1 unread notifications ----------
  const u1 = userIds.get('U1')!;
  const kinds = [
    { type: 'BOOKING_CONFIRMED', title: 'Booking confirmed', message: 'Your flight booking is confirmed.' },
    { type: 'REFUND_PROCESSED', title: 'Refund processed', message: 'Your refund for a cancelled booking has been processed.' },
    { type: 'FLIGHT_SCHEDULE_CHANGED', title: 'Flight schedule changed', message: 'The departure time of your flight LWA401 to London has changed. Please check your booking.' },
  ];
  for (const k of kinds) {
    const latest = await m.notification.collection.findOne({ user: u1, type: k.type }, { sort: { createdAt: -1 } });
    if (apply) {
      if (latest) {
        await m.notification.collection.updateOne({ _id: latest._id }, { $set: { isRead: false }, $unset: { readAt: '' } });
      } else {
        const doc = new m.notification({ user: u1, type: k.type, title: k.title, message: k.message, isRead: false });
        await doc.validate();
        const now = new Date();
        await m.notification.collection.insertOne({ ...doc.toObject(), createdAt: now, updatedAt: now, evalSeedId: `NOT1-${k.type}` } as never);
      }
    }
    say('NOT1', latest || apply ? 'OK' : 'TODO', `${k.type}: ${latest ? 'from the app' : apply ? 'added' : 'missing (added with --apply)'}, unread`);
  }

  // ---------- checks ----------
  await checkInventory(m, flightIds, say);
  await checkPayments(m, status, say);
  const h1 = await seeded(m.hotel.collection, 'H1');
  const reviews = h1 ? await m.review.countDocuments({ hotel: h1._id }) : 0;
  say('RV1', reviews >= 11 ? 'OK' : 'TODO', `${reviews} reviews on H1 (needs 11), average ${h1?.averageRating ?? '-'}`);
  const h2 = await seeded(m.hotel.collection, 'H2');
  const h2reviews = h2 ? await m.review.countDocuments({ hotel: h2._id }) : 0;
  say('H2', h2reviews === 0 ? 'OK' : 'PROBLEM', `${h2reviews} reviews (must be 0)`);
  const f3 = await seeded(m.flight.collection, 'F3');
  const eco = (f3?.cabins as { cabinClass: string; totalSeats: number; bookedSeats: number; heldSeats: number }[] | undefined)?.find((c) => c.cabinClass === 'ECONOMY');
  const free = eco ? eco.totalSeats - eco.bookedSeats - eco.heldSeats : -1;
  say('F3', free === 1 ? 'OK' : 'PROBLEM', `${free} Economy seat(s) available (must be 1)`);
  const audits = await m.audit.countDocuments({});
  say('LOG1', audits >= 3 ? 'OK' : 'TODO', `${audits} audit log entries`);
  for (const p of POSTS.filter((p) => p.likers)) {
    const post = await seeded(m.post.collection, p.id);
    if (!post) continue;
    const likes = await m.like.countDocuments({ post: post._id });
    const comments = await m.comment.countDocuments({ post: post._id, isHidden: { $ne: true } });
    if (likes !== post.likesCount || comments !== post.commentsCount) {
      say(p.id, 'PROBLEM', `stored likes/comments ${String(post.likesCount)}/${String(post.commentsCount)} but real ${likes}/${comments}: rerun evaluation.seed`);
    }
  }

  return { status, lines };
}

type Models = Record<string, { collection: { find: (f: object) => { toArray: () => Promise<Record<string, unknown>[]> }; findOne: (f: object) => Promise<unknown> }; countDocuments: (f: object) => Promise<number> }>;
type Say = (row: string, level: Line['level'], text: string) => void;

/** Seats on every seeded flight must match its confirmed/completed and pending bookings. */
async function checkInventory(m: Models, flightIds: Map<string, Types.ObjectId>, say: Say) {
  for (const [seedId, flightId] of flightIds) {
    const flight = (await m.flight.collection.findOne({ _id: flightId })) as { cabins: { cabinClass: string; bookedSeats: number; heldSeats: number }[] } | null;
    if (!flight) continue;
    const bookings = await m.flightBooking.collection
      .find({ $or: [{ outboundFlight: flightId }, { returnFlight: flightId }], status: { $in: ['CONFIRMED', 'COMPLETED', 'PENDING_PAYMENT'] } })
      .toArray();
    for (const cabin of flight.cabins) {
      let booked = 0;
      let held = 0;
      for (const b of bookings.filter((x) => x.cabinClass === cabin.cabinClass)) {
        const seats = (b.passengers as { type: string }[]).filter((p) => p.type !== 'INFANT').length;
        if (b.status === 'PENDING_PAYMENT') held += seats;
        else booked += seats;
      }
      if (booked !== cabin.bookedSeats || held !== cabin.heldSeats) {
        say(seedId, 'PROBLEM', `${cabin.cabinClass}: stored booked/held ${cabin.bookedSeats}/${cabin.heldSeats} but bookings say ${booked}/${held}`);
      }
    }
  }
}

/** Confirmed and completed bookings must have a real succeeded Stripe payment; cancelled ones a refund. */
async function checkPayments(m: Models, status: Record<string, RowStatus>, say: Say) {
  let refunds = 0;
  for (const [row, s] of Object.entries(status)) {
    if (!s.bookingId) continue;
    const payment = (await m.payment.collection.findOne({ bookingId: new Types.ObjectId(s.bookingId) })) as Record<string, unknown> | null;
    const intent = typeof payment?.stripePaymentIntentId === 'string' && payment.stripePaymentIntentId.startsWith('pi_');
    if (['CONFIRMED', 'COMPLETED'].includes(s.status ?? '') && !(intent && ['succeeded', 'partially_refunded'].includes(payment!.status as string))) {
      say(row, 'PROBLEM', `no succeeded Stripe payment (payment status ${String(payment?.status ?? 'none')})`);
    }
    if (s.status === 'CANCELLED') {
      const refund = (await m.refund.collection.findOne({ bookingId: new Types.ObjectId(s.bookingId) })) as Record<string, unknown> | null;
      if (refund?.stripeRefundId) refunds++;
      say(row, refund?.stripeRefundId ? 'OK' : 'PROBLEM', `refund ${String(refund?.status ?? 'missing')}`);
    }
    if (s.status === 'EXPIRED' && payment && payment.status !== 'expired') {
      say(row, 'PROBLEM', `payment status ${String(payment.status)} (expected expired, PaymentIntent cancelled)`);
    }
  }
  say('STR', refunds > 0 ? 'OK' : 'TODO', `${refunds} real Stripe refund(s) on seeded bookings`);
}

async function main() {
  const argv = process.argv.slice(2);
  const arg = (name: string) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined);
  const D = parseEvaluationDate(arg('--date'));
  const apply = argv.includes('--apply');
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new SeedError('Set MONGODB_URI first.');
  const connection = createConnection();
  try {
    await connection.openUri(uri, { serverSelectionTimeoutMS: 10000 });
    console.log(`${apply ? 'APPLY' : 'CHECK ONLY (pass --apply to finish bookings)'} for D = ${ymd(D)}`);
    const { status, lines } = await runFinish(connection, D, apply);
    for (const l of lines) console.log(`${l.level.padEnd(7)} ${l.row.padEnd(8)} ${l.text}`);
    const out = arg('--status-out');
    if (out) {
      fs.writeFileSync(out, JSON.stringify({ date: ymd(D), checkedAt: new Date().toISOString(), rows: status }, null, 2));
      console.log(`Status written to ${out}.`);
    }
  } finally {
    await connection.destroy();
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error(error instanceof SeedError ? error.message : `Finish failed: ${(error as Error).message}`);
    process.exitCode = 1;
  });
}
