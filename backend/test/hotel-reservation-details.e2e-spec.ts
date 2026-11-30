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
import { HotelBookingsModule } from '../src/hotel-bookings/hotel-bookings.module';
import { validationExceptionFactory } from '../src/common/validation/validation-exception.factory';

// setup-e2e.ts refuses remote hosts and creates a disposable database.
// GET /api/hotel-bookings/:id for the hotel checkout summary (HTL-4): a held reservation
// (PENDING_PAYMENT, HTL-18) is returned to its owner with holdExpiresAt.
describe('HTL-18 / HTL-20 GET /api/hotel-bookings/:id on an isolated local MongoDB', () => {
  let app: INestApplication;
  let db: Connection;
  let owner: string[];
  let other: string[];
  let ownerId: Types.ObjectId;
  let otherId: Types.ObjectId;
  let hotelId: Types.ObjectId;
  let roomId: Types.ObjectId;
  const http = () => app.getHttpServer();
  const get = (id: string, cookies?: string[]) => {
    const call = request(http()).get(`/api/hotel-bookings/${id}`);
    return cookies ? call.set('Cookie', cookies) : call;
  };

  async function login(email: string) {
    const password = 'TestPassword123';
    await request(http())
      .post('/api/auth/register')
      .send({ firstName: 'Test', lastName: 'Guest', email, password, acceptTerms: true })
      .expect(201);
    const result = await request(http()).post('/api/auth/login').send({ email, password }).expect(200);
    return (result.headers['set-cookie'] as unknown as string[]).map((value) => value.split(';')[0]);
  }

  async function reservation(over: Record<string, unknown>) {
    const created = await db.model('HotelBooking').create({
      user: ownerId,
      hotel: hotelId,
      rooms: [{ room: roomId, pricePerNight: 120, adults: 2, children: 1 }],
      checkIn: new Date('2027-01-10T00:00:00.000Z'),
      checkOut: new Date('2027-01-13T00:00:00.000Z'),
      totalPrice: 360,
      currency: 'USD',
      ...over,
    });
    return String(created._id);
  }

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        MongooseModule.forRoot(process.env.MONGODB_URI!),
        HotelBookingsModule,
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

    owner = await login('htl4-owner@example.com');
    other = await login('htl4-other@example.com');
    ownerId = (await db.model('User').findOne({ email: 'htl4-owner@example.com' }))!._id as Types.ObjectId;
    otherId = (await db.model('User').findOne({ email: 'htl4-other@example.com' }))!._id as Types.ObjectId;
    const hotel = await db.model('Hotel').create({
      name: 'HTL-4 Nile Hotel',
      address: '1 Corniche',
      city: new Types.ObjectId(),
      country: new Types.ObjectId(),
      starRating: 4,
    });
    hotelId = hotel._id as Types.ObjectId;
    const room = await db.model('Room').create({
      hotel: hotelId,
      roomNumber: '101',
      type: 'Double',
      beds: 2,
      maxOccupancy: 3,
      pricePerNight: 120,
    });
    roomId = room._id as Types.ObjectId;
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

  it('HTL-18 / PAY-02: the owner gets the held reservation with its summary and holdExpiresAt', async () => {
    const holdExpiresAt = new Date(Date.now() + 10 * 60 * 1000);
    const id = await reservation({ status: 'PENDING_PAYMENT', holdExpiresAt });

    const res = await get(id, owner).expect(200);

    expect(res.body).toMatchObject({
      id,
      status: 'PENDING_PAYMENT',
      holdExpiresAt: holdExpiresAt.toISOString(),
      bookingReference: null,
      policiesAcceptedAt: null,
      hotel: { id: String(hotelId), name: 'HTL-4 Nile Hotel', address: '1 Corniche' },
      checkIn: '2027-01-10',
      checkOut: '2027-01-13',
      nights: 3,
      adults: 2,
      children: 1,
      totalPrice: 360,
      currency: 'USD',
      refund: null,
    });
    expect(res.body.rooms).toEqual([
      { roomId: String(roomId), roomNumber: '101', type: 'Double', pricePerNight: 120, adults: 2, children: 1 },
    ]);
  });

  it('HTL-20: a confirmed reservation keeps its details and has holdExpiresAt null', async () => {
    const id = await reservation({
      status: 'CONFIRMED',
      bookingReference: 'HTL-4E2E01',
      holdExpiresAt: new Date(Date.now() - 60 * 1000),
      policiesAcceptedAt: new Date('2026-11-30T10:00:00.000Z'),
    });

    const res = await get(id, owner).expect(200);

    expect(res.body).toMatchObject({ status: 'CONFIRMED', bookingReference: 'HTL-4E2E01', holdExpiresAt: null });
  });

  it('HTL-18: an expired hold is not returned (404)', async () => {
    const id = await reservation({ status: 'EXPIRED', holdExpiresAt: new Date(Date.now() - 60 * 1000) });
    await get(id, owner).expect(404);
  });

  it("HTL-20: another guest's held reservation is a 404, not a 403", async () => {
    const id = await reservation({ user: otherId, status: 'PENDING_PAYMENT', holdExpiresAt: new Date(Date.now() + 600000) });
    await get(id, owner).expect(404);
    await get(id, other).expect(200);
  });

  it('HTL-20: without a session the request is rejected (401)', async () => {
    const id = await reservation({ status: 'PENDING_PAYMENT', holdExpiresAt: new Date(Date.now() + 600000) });
    await get(id).expect(401);
  });
});
