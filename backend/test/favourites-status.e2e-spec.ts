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
import { AuthModule } from '../src/auth/auth.module';
import { FavouritesModule } from '../src/favourites/favourites.module';
import { validationExceptionFactory } from '../src/common/validation/validation-exception.factory';

// setup-e2e.ts refuses remote hosts and creates a disposable database.
// BON-02: GET /api/favourites/:type/:id tells the Save button whether one item is saved.
describe('BON-02 GET /api/favourites/:type/:id on an isolated local MongoDB', () => {
  let app: INestApplication;
  let db: Connection;
  let owner: string[];
  let other: string[];
  let hotelId: string;
  let otherHotelId: string;
  const http = () => app.getHttpServer();
  const status = (type: string, id: string, cookies?: string[]) => {
    const call = request(http()).get(`/api/favourites/${type}/${id}`);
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

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        MongooseModule.forRoot(process.env.MONGODB_URI!),
        AuthModule,
        FavouritesModule,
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

    owner = await login('fav-owner@example.com');
    other = await login('fav-other@example.com');
    const hotel = (name: string) =>
      db.model('Hotel').create({ name, address: '1 Corniche', city: new Types.ObjectId(), country: new Types.ObjectId(), starRating: 4 });
    hotelId = String((await hotel('Saved Hotel'))._id);
    otherHotelId = String((await hotel('Other Hotel'))._id);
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

  it('BON-02: false before saving, true after PUT, false again after DELETE', async () => {
    expect((await status('hotel', hotelId, owner).expect(200)).body).toEqual({ type: 'hotel', id: hotelId, favourite: false });

    await request(http()).put(`/api/favourites/hotel/${hotelId}`).set('Cookie', owner).expect(200);
    expect((await status('hotel', hotelId, owner).expect(200)).body).toEqual({ type: 'hotel', id: hotelId, favourite: true });
    expect((await status('hotel', otherHotelId, owner).expect(200)).body.favourite).toBe(false);

    await request(http()).delete(`/api/favourites/hotel/${hotelId}`).set('Cookie', owner).expect(200);
    expect((await status('hotel', hotelId, owner).expect(200)).body.favourite).toBe(false);
  });

  it("BON-02: only answers for the caller's own favourites", async () => {
    await request(http()).put(`/api/favourites/hotel/${otherHotelId}`).set('Cookie', owner).expect(200);
    expect((await status('hotel', otherHotelId, other).expect(200)).body.favourite).toBe(false);
  });

  it('rejects an invalid type or id with field errors (400)', async () => {
    const badType = await status('flight', hotelId, owner).expect(400);
    expect(badType.body.errors).toEqual({ type: ['Type must be hotel or itinerary'] });
    const badId = await status('hotel', 'not-an-id', owner).expect(400);
    expect(badId.body.errors).toEqual({ id: ['ID must be a valid ID'] });
  });

  it('without a session the request is rejected (401)', async () => {
    await status('hotel', hotelId).expect(401);
  });
});
