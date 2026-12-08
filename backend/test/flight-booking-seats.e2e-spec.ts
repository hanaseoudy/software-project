import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { getConnectionToken, MongooseModule } from '@nestjs/mongoose';
import { Connection, Types } from 'mongoose';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { rm } from 'fs/promises';
import { tmpdir } from 'os';
import * as path from 'path';
import { FlightBookingsModule } from '../src/flight-bookings/flight-bookings.module';
import { validationExceptionFactory } from '../src/common/validation/validation-exception.factory';

// setup-e2e.ts refuses remote hosts and creates a disposable database.
// GET /api/flight-bookings/:id/seats for the FLT-17 seat step (FLT-28): the owner gets the
// passengers with their ids, whether seats can be chosen, and the seats other active bookings
// (Confirmed, or a hold that has not expired) already took on the booking's flights.
describe('FLT-28 GET /api/flight-bookings/:id/seats on an isolated local MongoDB', () => {
  let app: INestApplication;
  let db: Connection;
  let owner: string[];
  let other: string[];
  let ownerId: Types.ObjectId;
  let otherId: Types.ObjectId;
  const http = () => app.getHttpServer();
  const seats = (id: string, cookies?: string[]) => {
    const call = request(http()).get(`/api/flight-bookings/${id}/seats`);
    return cookies ? call.set('Cookie', cookies) : call;
  };
  const inTenMinutes = () => new Date(Date.now() + 10 * 60 * 1000);
  const aMinuteAgo = () => new Date(Date.now() - 60 * 1000);

  async function login(email: string) {
    const password = 'TestPassword123';
    await request(http())
      .post('/api/auth/register')
      .send({ firstName: 'Test', lastName: 'Traveller', email, password, acceptTerms: true })
      .expect(201);
    const result = await request(http()).post('/api/auth/login').send({ email, password }).expect(200);
    return (result.headers['set-cookie'] as unknown as string[]).map((value) => value.split(';')[0]);
  }

  const passenger = (firstName: string, type: string, seatNumber?: string) => ({
    firstName,
    lastName: 'Test',
    type,
    dateOfBirth: new Date(type === 'INFANT' ? '2026-01-01' : '1990-05-20'),
    documentType: 'PASSPORT',
    documentNumber: `P-${firstName}`,
    ...(seatNumber ? { seatNumber } : {}),
  });

  async function booking(over: Record<string, unknown>) {
    const created = await db.model('FlightBooking').create({
      user: ownerId,
      outboundFlight: new Types.ObjectId(),
      tripType: 'ONE_WAY',
      cabinClass: 'ECONOMY',
      passengers: [passenger('Adult', 'ADULT')],
      totalPrice: 200,
      currency: 'USD',
      ...over,
    });
    return created;
  }

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        MongooseModule.forRoot(process.env.MONGODB_URI!),
        FlightBookingsModule,
      ],
    }).compile();
    app = module.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, transform: true, exceptionFactory: validationExceptionFactory }),
    );
    await app.init();
    db = app.get<Connection>(getConnectionToken());
    expect(db.name).toBe(process.env.E2E_DATABASE_NAME);
    for (const model of Object.values(db.models)) await model.init();

    owner = await login('flt17-owner@example.com');
    other = await login('flt17-other@example.com');
    ownerId = (await db.model('User').findOne({ email: 'flt17-owner@example.com' }))!._id as Types.ObjectId;
    otherId = (await db.model('User').findOne({ email: 'flt17-other@example.com' }))!._id as Types.ObjectId;
  });

  afterAll(async () => {
    try {
      if (db && db.name === process.env.E2E_DATABASE_NAME && /^travel_e2e_[a-f0-9]{32}$/.test(db.name))
        await db.dropDatabase();
    } finally {
      if (app) await app.close();
      const directory = process.env.UPLOADS_DIR;
      if (directory && path.dirname(directory) === tmpdir() && path.basename(directory).startsWith('travel-uploads-e2e-'))
        await rm(directory, { recursive: true, force: true });
    }
  });

  it('FLT-28: the owner gets the passengers and only the seats active bookings took on the flight', async () => {
    const flight = new Types.ObjectId();
    const holdExpiresAt = inTenMinutes();
    const mine = await booking({
      outboundFlight: flight,
      status: 'PENDING_PAYMENT',
      holdExpiresAt,
      passengers: [passenger('Adult', 'ADULT', '4D'), passenger('Child', 'CHILD'), passenger('Baby', 'INFANT')],
    });
    // Taken: another traveller's Confirmed booking and an active hold on the same flight.
    await booking({ user: otherId, outboundFlight: flight, status: 'CONFIRMED', passengers: [passenger('A', 'ADULT', '12A')] });
    await booking({
      user: otherId,
      outboundFlight: flight,
      status: 'PENDING_PAYMENT',
      holdExpiresAt: inTenMinutes(),
      passengers: [passenger('B', 'ADULT', '2C')],
    });
    // Not taken: an expired hold, a cancelled booking, and a booking on another flight.
    await booking({
      user: otherId,
      outboundFlight: flight,
      status: 'PENDING_PAYMENT',
      holdExpiresAt: aMinuteAgo(),
      passengers: [passenger('C', 'ADULT', '7B')],
    });
    await booking({ user: otherId, outboundFlight: flight, status: 'CANCELLED', passengers: [passenger('D', 'ADULT', '8B')] });
    await booking({ user: otherId, status: 'CONFIRMED', passengers: [passenger('E', 'ADULT', '9B')] });

    const res = await seats(String(mine._id), owner).expect(200);

    const ids = (mine.passengers as Array<{ _id: Types.ObjectId }>).map((p) => String(p._id));
    expect(res.body).toEqual({
      bookingId: String(mine._id),
      status: 'PENDING_PAYMENT',
      tripType: 'ONE_WAY',
      holdExpiresAt: holdExpiresAt.toISOString(),
      canSelect: true,
      passengers: [
        { passengerId: ids[0], firstName: 'Adult', lastName: 'Test', type: 'ADULT', seatNumber: '4D' },
        { passengerId: ids[1], firstName: 'Child', lastName: 'Test', type: 'CHILD', seatNumber: null },
        { passengerId: ids[2], firstName: 'Baby', lastName: 'Test', type: 'INFANT', seatNumber: null },
      ],
      occupiedSeats: ['2C', '12A'],
    });
    // Only seat numbers are returned, never who holds them.
    expect(JSON.stringify(res.body)).not.toContain(String(otherId));
  });

  it('FLT-28: on a round trip, a seat taken on the return flight is listed too', async () => {
    const outbound = new Types.ObjectId();
    const back = new Types.ObjectId();
    const mine = await booking({
      tripType: 'ROUND_TRIP',
      outboundFlight: outbound,
      returnFlight: back,
      status: 'PENDING_PAYMENT',
      holdExpiresAt: inTenMinutes(),
    });
    await booking({ user: otherId, outboundFlight: back, status: 'CONFIRMED', passengers: [passenger('F', 'ADULT', '3A')] });

    const res = await seats(String(mine._id), owner).expect(200);

    expect(res.body).toMatchObject({ tripType: 'ROUND_TRIP', occupiedSeats: ['3A'] });
  });

  it('FLT-28: seats can no longer be chosen once the booking is paid or the hold has ended', async () => {
    const paid = await booking({ status: 'CONFIRMED' });
    const expired = await booking({ status: 'PENDING_PAYMENT', holdExpiresAt: aMinuteAgo() });

    expect((await seats(String(paid._id), owner).expect(200)).body.canSelect).toBe(false);
    expect((await seats(String(expired._id), owner).expect(200)).body.canSelect).toBe(false);
  });

  it("FLT-28: another traveller's booking is a 404; a bad id is a 400; no session is a 401", async () => {
    const theirs = await booking({ user: otherId, status: 'PENDING_PAYMENT', holdExpiresAt: inTenMinutes() });

    await seats(String(theirs._id), owner).expect(404);
    await seats(String(theirs._id), other).expect(200);
    await seats('not-an-id', owner).expect(400);
    await seats(String(theirs._id)).expect(401);
  });
});
