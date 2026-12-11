// Final evaluation: re-creates the Seed List rows that expire, right before the slot ("Re-apply" rows).
//
//   node --env-file=.env dist/evaluation/evaluation.reapply.js --api https://<backend>/api \
//     --secrets <file> [--only lock,session,hold,fx,fxfail] [--apply]
//
//   lock     U4: 5 failed logins and a lock that ends 15 minutes from now (ACC-S03).
//   session  S1: U2's newest session looks inactive for 31 minutes (ACC-S06). Log in as U2 in the
//            evaluation browser first; this only backdates that session's last activity.
//   hold     HOLD-F5: a Pending Payment hold on F5 by U7 with a started PaymentIntent (FLT-S08).
//            Holds last 10 minutes, so run this right before FLT-S08.
//   fx       FX1: asks the app for I5's converted budget so today's exchange rates are fetched and cached.
//   fxfail   FXF (ITN-S05), not run by default: first set FX_RATES_API_URL on the deployed backend to
//            https://127.0.0.1:9/latest (the call fails on the server itself, so the key is never sent
//            anywhere). The app calls the API once a day, so this moves the cache's last refresh day back
//            to yesterday; the next budget then calls the broken URL and falls back to the cached rates.
//            The cached rates are kept. Afterwards restore the URL: the app may refresh once more that day.
//
// Dry run by default. It only changes U4, U2's newest session, its own hold and the FX cache's refresh day.

import 'reflect-metadata';
import * as fs from 'fs';
import { createConnection, Types } from 'mongoose';
import { Session, SessionSchema } from '../auth/schemas/session.schema';
import { FlightBooking, FlightBookingSchema } from '../flight-bookings/schemas/flight-booking.schema';
import { User, UserSchema } from '../users/schemas/user.schema';
import { SeedError } from './evaluation.seed';

const MINUTE = 60_000;

async function login(api: string, email: string, password: string): Promise<string> {
  const res = await fetch(`${api}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) });
  if (res.status >= 300) throw new SeedError(`Login as ${email} failed (${res.status}).`);
  return res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
}
async function call(api: string, cookie: string, method: string, path: string, body?: unknown) {
  const res = await fetch(`${api}${path}`, {
    method,
    headers: { cookie, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (res.status >= 300) throw new SeedError(`${method} ${path} failed (${res.status}): ${JSON.stringify(json)?.slice(0, 200)}`);
  return json!;
}

async function main() {
  const argv = process.argv.slice(2);
  const arg = (name: string) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined);
  const apply = argv.includes('--apply');
  const only = new Set((arg('--only') ?? 'lock,session,hold,fx').split(','));
  const api = arg('--api')?.replace(/\/$/, '');
  const secrets = arg('--secrets');
  if ((only.has('hold') || only.has('fx') || only.has('fxfail')) && (!api || !secrets)) throw new SeedError('hold, fx and fxfail need --api <deployed backend /api URL> and --secrets <file>.');
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new SeedError('Set MONGODB_URI first.');
  const password = secrets ? (JSON.parse(fs.readFileSync(secrets, 'utf8')) as { password: string }).password : '';

  const connection = createConnection();
  const users = connection.model(User.name, UserSchema);
  const sessions = connection.model(Session.name, SessionSchema);
  const bookings = connection.model(FlightBooking.name, FlightBookingSchema);
  const seeded = async (collection: string, id: string) => connection.collection(collection).findOne({ evalSeedId: id });
  try {
    await connection.openUri(uri, { serverSelectionTimeoutMS: 10000 });
    console.log(apply ? 'APPLY' : 'DRY RUN (pass --apply to change anything)');

    if (only.has('lock')) {
      const u4 = await seeded('users', 'U4');
      if (!u4) throw new SeedError('U4 is not seeded.');
      const lockedUntil = new Date(Date.now() + 15 * MINUTE);
      if (apply) await users.collection.updateOne({ _id: u4._id, evalSeedId: 'U4' }, { $set: { failedLoginAttempts: 5, lockedUntil } });
      console.log(`U4 locked until ${lockedUntil.toISOString()} (15 minutes).`);
    }

    if (only.has('session')) {
      const u2 = await seeded('users', 'U2');
      const latest = u2 ? await sessions.findOne({ user: u2._id, revokedAt: null, expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 }).lean() : null;
      if (!latest) {
        console.log('S1: U2 has no active session. Log in as U2 in the evaluation browser, then run --only session again.');
      } else {
        const lastActivityAt = new Date(Date.now() - 31 * MINUTE);
        if (apply) await sessions.collection.updateOne({ _id: latest._id }, { $set: { lastActivityAt } });
        console.log(`S1: U2 session ${String(latest._id)} last activity set to ${lastActivityAt.toISOString()} (31 minutes ago).`);
      }
    }

    if (only.has('hold')) {
      const f5 = await seeded('flights', 'F5');
      const u7 = await seeded('users', 'U7');
      if (!f5 || !u7) throw new SeedError('F5 / U7 are not seeded.');
      const active = await bookings.collection.findOne({ user: u7._id, outboundFlight: f5._id, status: 'PENDING_PAYMENT', holdExpiresAt: { $gt: new Date() } });
      if (active) {
        console.log(`HOLD-F5: an active hold already exists (${String(active._id)}), until ${(active.holdExpiresAt as Date).toISOString()}.`);
      } else if (apply) {
        const cookie = await login(api!, 'u7.nour@evaltrip.test', password);
        const hold = await call(api!, cookie, 'POST', '/flight-bookings/hold', {
          outboundFlightId: String(f5._id), tripType: 'ONE_WAY', cabinClass: 'ECONOMY',
          passengers: [{ firstName: 'Nour', lastName: 'Tarek', type: 'ADULT', dateOfBirth: '1995-07-02', documentType: 'PASSPORT', documentNumber: 'EVHOLDF5U7' }],
        });
        const bookingId = String(hold.id ?? hold._id);
        await call(api!, cookie, 'POST', `/bookings/flight/${bookingId}/accept-policies`);
        await call(api!, cookie, 'POST', '/payments', { bookingType: 'flight', bookingId });
        await bookings.collection.updateOne({ _id: new Types.ObjectId(bookingId) }, { $set: { evalSeedId: 'HOLD-F5' } });
        console.log(`HOLD-F5: hold ${bookingId} created on F5 with a PaymentIntent; it expires in 10 minutes.`);
      } else {
        console.log('HOLD-F5: would create a hold on F5 as U7 and start its payment.');
      }
    }

    if (only.has('fx')) {
      const i5 = await seeded('itineraries', 'I5');
      if (!i5) throw new SeedError('I5 is not seeded.');
      if (apply) {
        const cookie = await login(api!, 'u1.laila@evaltrip.test', password);
        const summary = await call(api!, cookie, 'GET', `/itineraries/${String(i5._id)}/budget-summary?convert=preferred`);
        console.log(`FX1: converted budget returned; rate date ${JSON.stringify((summary as { converted?: { rateDate?: string } }).converted?.rateDate ?? summary.rateDate ?? 'see response')}.`);
      }
      const snapshot = await connection.collection('exchange_rate_snapshots').findOne({});
      console.log(`FX1: cached rates refreshed on ${String(snapshot?.refreshDay ?? 'never')}, rate date ${String(snapshot?.lastGood?.rateDate ?? '-')}.`);
    }

    if (only.has('fxfail')) {
      const cache = connection.collection<{ _id: string; refreshDay?: string; status?: string; lastGood?: { rateDate?: unknown } }>('exchange_rate_snapshots');
      const snapshot = await cache.findOne({ _id: 'fxratesapi:USD' });
      if (!snapshot?.lastGood) throw new SeedError('FXF: there are no cached rates to fall back to. Run --only fx (with the real URL) first.');
      const yesterday = new Date(Date.now() - 24 * 60 * MINUTE).toISOString().slice(0, 10);
      console.log(`FXF: cache last refreshed ${String(snapshot.refreshDay)} (${String(snapshot.status)}); cached rate date ${String(snapshot.lastGood.rateDate)}.`);
      if (!apply) {
        console.log(`FXF: would set the last refresh day to ${yesterday}, then open I5's budget as U1 and report the rate status.`);
      } else {
        // Only the refresh bookkeeping changes; lastGood (the cached rates) is not touched.
        await cache.updateOne({ _id: 'fxratesapi:USD' }, { $set: { refreshDay: yesterday, status: 'succeeded', attempts: 0 }, $unset: { retryAfter: '', claimToken: '' } });
        const i5 = await seeded('itineraries', 'I5');
        if (!i5) throw new SeedError('I5 is not seeded.');
        const cookie = await login(api!, 'u1.laila@evaltrip.test', password);
        const summary = await call(api!, cookie, 'GET', `/itineraries/${String(i5._id)}/budget-summary?convert=preferred`);
        const rates = (summary as { converted?: { exchangeRates?: { status?: string; rateDate?: string | null } } }).converted?.exchangeRates;
        console.log(`FXF: I5's budget now reports rates "${String(rates?.status)}", rate date ${String(rates?.rateDate)}.`);
        if (rates?.status !== 'cached_fallback') {
          console.log('FXF: expected "cached_fallback". Check that FX_RATES_API_URL on the deployed backend is https://127.0.0.1:9/latest and that it has finished redeploying, then run this again.');
        }
      }
    }
  } finally {
    await connection.destroy();
  }
}

if (require.main === module) {
  main().catch((error: unknown) => {
    console.error(error instanceof SeedError ? error.message : `Re-apply failed: ${(error as Error).message}`);
    process.exitCode = 1;
  });
}
