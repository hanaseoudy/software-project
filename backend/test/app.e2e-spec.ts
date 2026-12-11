import { Test } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { getConnectionToken } from '@nestjs/mongoose';
import { SwaggerModule } from '@nestjs/swagger';
import { Connection } from 'mongoose';
import cookieParser from 'cookie-parser';
import request from 'supertest';
import { rm } from 'fs/promises';
import { tmpdir } from 'os';
import * as path from 'path';
import sharp from 'sharp';
import { AppModule } from '../src/app.module';
import { ACCESS_COOKIE } from '../src/auth/auth.cookies';
import { createSwaggerConfig } from '../src/common/swagger.config';
import { validationExceptionFactory } from '../src/common/validation/validation-exception.factory';
import { UploadsService } from '../src/uploads/uploads.service';
import { ImageCategory } from '../src/uploads/uploads.constants';

// setup-e2e.ts refuses remote databases before AppModule is imported.
describe('Backend regressions against disposable MongoDB', () => {
  let app: INestApplication;
  let db: Connection;
  let sequence = 0;
  const password = 'TestPassword123';
  const cookies = (res: request.Response): string[] =>
    (res.headers['set-cookie'] as unknown as string[]).map(value => value.split(';')[0]);
  const login = (email: string, suppliedPassword = password) => request(app.getHttpServer())
    .post('/api/auth/login').send({ email, password: suppliedPassword });
  const register = async (role = 'user') => {
    const email = `test${++sequence}@example.com`;
    const response = await request(app.getHttpServer()).post('/api/auth/register')
      .send({ firstName: 'Test', lastName: 'User', email, password, acceptTerms: true }).expect(201);
    if (role !== 'user') await db.model('User').updateOne({ email }, { $set: { role } });
    return { email, id: response.body.id };
  };
  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication();
    app.use(cookieParser());
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true, exceptionFactory: validationExceptionFactory }));
    await app.init();
    db = app.get<Connection>(getConnectionToken());
    expect(db.name).toBe(process.env.E2E_DATABASE_NAME);
  });
  afterAll(async () => {
    try {
      if (db && db.name === process.env.E2E_DATABASE_NAME && /^travel_e2e_[a-f0-9]{32}$/.test(db.name)) {
        await db.dropDatabase();
      }
    } finally {
      if (app) await app.close();
      const directory = process.env.UPLOADS_DIR;
      if (directory && path.dirname(directory) === tmpdir() && path.basename(directory).startsWith('travel-uploads-e2e-')) {
        await rm(directory, { recursive: true, force: true });
      }
    }
  });
  it('enforces post/comment ownership, validates edits and cleans up deletions (BLG-04, BLG-07)', async () => {
    const owner = await register();
    const visitor = await register();
    const ownerCookie = cookies(await login(owner.email));
    const visitorCookie = cookies(await login(visitor.email));
    const server = app.getHttpServer();
    const created = await request(server).post('/api/posts').set('Cookie', ownerCookie)
      .send({ title: 'Before', content: 'Body', status: 'published', tags: ['egypt'] }).expect(201);
    const postId = created.body.id;
    await request(server).patch(`/api/posts/${postId}`).send({ title: 'After' }).expect(401);
    await request(server).patch(`/api/posts/${postId}`).set('Cookie', visitorCookie).send({ title: 'After' }).expect(403);
    await request(server).delete(`/api/posts/${postId}`).set('Cookie', visitorCookie).expect(403);
    for (const invalid of [{ title: ' ' }, { content: null }, { status: null }, { tags: null }]) {
      await request(server).patch(`/api/posts/${postId}`).set('Cookie', ownerCookie).send(invalid).expect(400);
    }
    const edited = await request(server).patch(`/api/posts/${postId}`).set('Cookie', ownerCookie)
      .send({ title: 'After', content: 'Edited body' }).expect(200);
    expect(edited.body).toMatchObject({ title: 'After', content: 'Edited body', tags: ['egypt'], status: 'published' });
    const commented = await request(server).post(`/api/posts/${postId}/comments`).set('Cookie', visitorCookie)
      .send({ text: 'Original' }).expect(201);
    const commentId = commented.body.id;
    await request(server).patch(`/api/comments/${commentId}`).send({ text: 'Edit' }).expect(401);
    await request(server).delete(`/api/comments/${commentId}`).expect(401);
    await request(server).patch(`/api/comments/${commentId}`).set('Cookie', ownerCookie).send({ text: 'Edit' }).expect(403);
    await request(server).delete(`/api/comments/${commentId}`).set('Cookie', ownerCookie).expect(403);
    for (const invalid of [{ text: ' ' }, { text: 'x'.repeat(501) }, { text: null }, { text: 'Edit', author: owner.id }]) {
      await request(server).patch(`/api/comments/${commentId}`).set('Cookie', visitorCookie).send(invalid).expect(400);
    }
    const updated = await request(server).patch(`/api/comments/${commentId}`).set('Cookie', visitorCookie)
      .send({ text: ' Edited ' }).expect(200);
    expect(updated.body).toMatchObject({ text: 'Edited', createdAt: commented.body.createdAt, author: { id: visitor.id } });
    const countFailure = jest.spyOn(db.model('Post'), 'updateOne').mockImplementationOnce(() => ({
      exec: () => Promise.reject(new Error('Simulated counter failure')),
    }) as any);
    try {
      await request(server).delete(`/api/comments/${commentId}`).set('Cookie', visitorCookie).expect(500);
    } finally {
      countFailure.mockRestore();
    }
    expect(await db.model('Comment').findById(commentId)).not.toBeNull();
    expect((await db.model('Post').findById(postId)).commentsCount).toBe(1);
    const deletions = await Promise.all([0, 1].map(() => request(server).delete(`/api/comments/${commentId}`).set('Cookie', visitorCookie)));
    expect(deletions.map(res => res.status).sort()).toEqual([204, 404]);
    expect((await db.model('Post').findById(postId)).commentsCount).toBe(0);
    await request(server).post(`/api/posts/${postId}/comments`).set('Cookie', visitorCookie).send({ text: 'Another' }).expect(201);
    await request(server).post(`/api/posts/${postId}/like`).set('Cookie', visitorCookie).expect(201);
    const cleanupFailure = jest.spyOn(db.model('Like'), 'deleteMany').mockImplementationOnce(() => ({
      exec: () => Promise.reject(new Error('Simulated cleanup failure')),
    }) as any);
    try {
      await request(server).delete(`/api/posts/${postId}`).set('Cookie', ownerCookie).expect(500);
    } finally {
      cleanupFailure.mockRestore();
    }
    expect(await db.model('Post').findById(postId)).not.toBeNull();
    expect(await db.model('Comment').countDocuments({ post: postId })).toBe(1);
    expect(await db.model('Like').countDocuments({ post: postId })).toBe(1);
    await request(server).delete(`/api/posts/${postId}`).set('Cookie', ownerCookie).expect(204);
    expect(await db.model('Comment').countDocuments({ post: postId })).toBe(0);
    expect(await db.model('Like').countDocuments({ post: postId })).toBe(0);
    await request(server).get(`/api/posts/${postId}`).expect(404);
    await request(server).delete(`/api/posts/${postId}`).set('Cookie', ownerCookie).expect(404);
    const draft = await request(server).post('/api/posts').set('Cookie', ownerCookie).send({ title: 'Draft', content: 'Body' }).expect(201);
    await request(server).patch(`/api/posts/${draft.body.id}`).set('Cookie', ownerCookie).send({ status: 'published' }).expect(200);
    await request(server).delete(`/api/posts/${draft.body.id}`).set('Cookie', ownerCookie).expect(204);
  }, 30000);

  // BE-6 (TASK-130, BLG-03, BLG-04): GET /api/posts/:id reads the login cookie if present. The author gets their
  // own draft in full; guests, other users and admins keep the BLG-02 behaviour (drafts 404, never 401).
  describe('BE-6: GET /api/posts/:id with optional login', () => {
    // BLG-02 post page fields; BE-6 adds only "status", and only for the author's own draft
    // BLG-06 (TASK-218) adds likedByMe to every post page (false for guests)
    const PUBLIC_POST_KEYS = ['author', 'comments', 'content', 'createdAt', 'id', 'images', 'likedByMe', 'likesCount', 'tags', 'title'];
    const getPost = (id: string, cookie?: string[]) => {
      const call = request(app.getHttpServer()).get(`/api/posts/${id}`);
      return cookie ? call.set('Cookie', cookie) : call;
    };
    const expectNotFound = async (id: string, cookie?: string[]) => {
      const response = await getPost(id, cookie);
      expect(response.status).not.toBe(401);
      expect(response.status).toBe(404);
      expect(response.body.message).toBe('Post not found');
    };
    const createDraft = async (authorCookie: string[], withImage = false) => {
      const server = app.getHttpServer();
      const created = await request(server).post('/api/posts').set('Cookie', authorCookie)
        .send({ title: 'My draft', content: 'Draft body', tags: ['egypt', 'food'] }).expect(201);
      expect(created.body.status).toBe('draft');
      let imageUrl: string | undefined;
      if (withImage) {
        const png = await sharp({ create: { width: 2, height: 2, channels: 3, background: 'red' } }).png().toBuffer();
        const uploaded = await request(server).post(`/api/posts/${created.body.id}/images`).set('Cookie', authorCookie)
          .attach('image', png, { filename: 'draft.png', contentType: 'image/png' }).expect(201);
        imageUrl = uploaded.body.url;
      }
      return { id: created.body.id as string, imageUrl };
    };
    // An access token for the author's real, live session, signed with the e2e secret; only "exp" is chosen here
    const accessTokenFor = async (userId: string, exp: number) => {
      const session = await db.model('Session').findOne({ user: userId, revokedAt: null }).lean<{ _id: unknown }>();
      expect(session).not.toBeNull();
      const token = await new JwtService().signAsync(
        { sub: userId, sid: String(session!._id), role: 'user', exp },
        { secret: process.env.JWT_ACCESS_SECRET },
      );
      return [`${ACCESS_COOKIE}=${token}`];
    };

    it('BE-6, BLG-04: the author opens their own draft with body, tags, images and status "draft"', async () => {
      const author = await register();
      const authorCookie = cookies(await login(author.email).expect(200));
      const draft = await createDraft(authorCookie, true);
      const response = await getPost(draft.id, authorCookie).expect(200);
      expect(response.body).toEqual({
        id: draft.id,
        title: 'My draft',
        author: { id: author.id, name: 'Test User' },
        createdAt: expect.any(String),
        content: 'Draft body',
        tags: ['egypt', 'food'],
        images: [draft.imageUrl],
        likesCount: 0,
        likedByMe: false,
        comments: [],
        status: 'draft',
        // BLG-10: only the author gets the image ids, which removing an image needs
        imageItems: [{ id: expect.any(String), url: draft.imageUrl }],
      });
    }, 30000);

    it('BE-6: another user, an admin and a guest get 404 on the draft, never 401', async () => {
      const author = await register();
      const other = await register();
      const admin = await register('admin');
      const authorCookie = cookies(await login(author.email).expect(200));
      const otherCookie = cookies(await login(other.email).expect(200));
      const adminCookie = cookies(await login(admin.email).expect(200));
      const draft = await createDraft(authorCookie);
      await expectNotFound(draft.id, otherCookie);
      await expectNotFound(draft.id, adminCookie);
      await expectNotFound(draft.id);
      // the same draft is still there for its author, so the 404s above come from the viewer, not the post
      await getPost(draft.id, authorCookie).expect(200);
    }, 30000);

    it('BE-6: a garbage or expired access_token cookie is treated as a guest (404 on the draft, never 401)', async () => {
      const author = await register();
      const authorCookie = cookies(await login(author.email).expect(200));
      const draft = await createDraft(authorCookie);
      await expectNotFound(draft.id, [`${ACCESS_COOKIE}=not-a-jwt`]);
      await expectNotFound(draft.id, [`${ACCESS_COOKIE}=`]);
      const now = Math.floor(Date.now() / 1000);
      await expectNotFound(draft.id, await accessTokenFor(author.id, now - 60));
      // control: the same token with a future expiry opens the draft, so only the expiry caused the 404
      const live = await getPost(draft.id, await accessTokenFor(author.id, now + 600)).expect(200);
      expect(live.body.status).toBe('draft');
    }, 30000);

    it('BE-6, BLG-02: a published post returns the same body to a guest and to its author (plus the author-only image ids), with no "status" key', async () => {
      const author = await register();
      const authorCookie = cookies(await login(author.email).expect(200));
      const created = await request(app.getHttpServer()).post('/api/posts').set('Cookie', authorCookie)
        .send({ title: 'Published', content: 'Public body', tags: ['egypt'], status: 'published' }).expect(201);
      const asGuest = await getPost(created.body.id).expect(200);
      const asAuthor = await getPost(created.body.id, authorCookie).expect(200);
      expect(Object.keys(asGuest.body).sort()).toEqual(PUBLIC_POST_KEYS);
      expect(asGuest.body).not.toHaveProperty('status');
      expect(asGuest.body).toMatchObject({ title: 'Published', content: 'Public body', tags: ['egypt'], images: [] });
      // BLG-10: the author also gets "imageItems" (the image ids); everything else is the same
      expect(asAuthor.body).toEqual({ ...asGuest.body, imageItems: [] });
    }, 30000);

    it('BLG-06 (TASK-218): likedByMe is true after liking, false after unliking, and false for guests and other users', async () => {
      const server = app.getHttpServer();
      const author = await register();
      const reader = await register();
      const authorCookie = cookies(await login(author.email).expect(200));
      const readerCookie = cookies(await login(reader.email).expect(200));
      const created = await request(server).post('/api/posts').set('Cookie', authorCookie)
        .send({ title: 'Liked', content: 'Body', status: 'published' }).expect(201);
      const id = created.body.id as string;
      expect((await getPost(id, readerCookie).expect(200)).body).toMatchObject({ likedByMe: false, likesCount: 0 });

      await request(server).post(`/api/posts/${id}/like`).set('Cookie', readerCookie).expect(201);
      expect((await getPost(id, readerCookie).expect(200)).body).toMatchObject({ likedByMe: true, likesCount: 1 });
      expect((await getPost(id, authorCookie).expect(200)).body).toMatchObject({ likedByMe: false, likesCount: 1 });
      expect((await getPost(id).expect(200)).body).toMatchObject({ likedByMe: false, likesCount: 1 });

      await request(server).delete(`/api/posts/${id}/like`).set('Cookie', readerCookie).expect(200);
      expect((await getPost(id, readerCookie).expect(200)).body).toMatchObject({ likedByMe: false, likesCount: 0 });
    }, 30000);

    // GEN-10: "Hidden content is visible only to its author and admins."
    it('GEN-10: the author\'s hidden draft is still returned to the author, marked hidden; a guest gets 404', async () => {
      const author = await register();
      const authorCookie = cookies(await login(author.email).expect(200));
      const draft = await createDraft(authorCookie);
      await getPost(draft.id, authorCookie).expect(200);
      await db.model('Post').updateOne({ _id: draft.id }, { $set: { isHidden: true } });
      const response = await getPost(draft.id, authorCookie).expect(200);
      expect(response.body).toMatchObject({ status: 'draft', hidden: true });
      await expectNotFound(draft.id);
    }, 30000);

    it('GEN-10, BLG-10: a hidden published post: author and admin 200 marked hidden (ids for the author only), others 404', async () => {
      const server = app.getHttpServer();
      const author = await register();
      const other = await register();
      const admin = await register('admin');
      const authorCookie = cookies(await login(author.email).expect(200));
      const otherCookie = cookies(await login(other.email).expect(200));
      const adminCookie = cookies(await login(admin.email).expect(200));
      const created = await request(server).post('/api/posts').set('Cookie', authorCookie)
        .send({ title: 'Hidden one', content: 'Body', status: 'published' }).expect(201);
      const id = created.body.id as string;
      const png = await sharp({ create: { width: 2, height: 2, channels: 3, background: 'red' } }).png().toBuffer();
      const image = await request(server).post(`/api/posts/${id}/images`).set('Cookie', authorCookie)
        .attach('image', png, { filename: 'hidden.png', contentType: 'image/png' }).expect(201);
      await db.model('Post').updateOne({ _id: id }, { $set: { isHidden: true } });

      const asAuthor = await getPost(id, authorCookie).expect(200);
      expect(asAuthor.body).toMatchObject({ id, hidden: true, imageItems: [{ id: image.body.id, url: image.body.url }] });
      expect(asAuthor.body).not.toHaveProperty('status');

      const asAdmin = await getPost(id, adminCookie).expect(200);
      expect(asAdmin.body).toMatchObject({ id, hidden: true, images: [image.body.url] });
      expect(asAdmin.body).not.toHaveProperty('imageItems');

      await expectNotFound(id, otherCookie);
      await expectNotFound(id);

      // BLG-03: My posts tells the author which posts are hidden
      const mine = await request(server).get('/api/posts/mine').set('Cookie', authorCookie).expect(200);
      expect(mine.body.items).toEqual([expect.objectContaining({ id, hidden: true })]);
      // BLG-10: the author can remove the image the post already had, using the id from imageItems
      await request(server).delete(`/api/posts/${id}/images/${image.body.id}`).set('Cookie', authorCookie).expect(200);
      expect((await getPost(id, authorCookie).expect(200)).body.imageItems).toEqual([]);
    }, 30000);

    it('GEN-10: an admin still gets 404 for someone else\'s hidden draft', async () => {
      const author = await register();
      const admin = await register('admin');
      const authorCookie = cookies(await login(author.email).expect(200));
      const adminCookie = cookies(await login(admin.email).expect(200));
      const draft = await createDraft(authorCookie);
      await db.model('Post').updateOne({ _id: draft.id }, { $set: { isHidden: true } });
      await expectNotFound(draft.id, adminCookie);
    }, 30000);

    it('BE-6, ACC-12: a draft whose author is deactivated returns 404, also with the author\'s old cookie', async () => {
      const author = await register();
      const authorCookie = cookies(await login(author.email).expect(200));
      const draft = await createDraft(authorCookie);
      await getPost(draft.id, authorCookie).expect(200);
      await db.model('User').updateOne({ _id: author.id }, { $set: { status: 'deactivated' } });
      await expectNotFound(draft.id, authorCookie);
      await expectNotFound(draft.id);
    }, 30000);
  });
  it('serves the application with the production API prefix', async () => {
    await request(app.getHttpServer()).get('/api').expect(200).expect('Hello World!');
  });
  it('registers every Swagger cookie security scheme referenced by operations', () => {
    const document = SwaggerModule.createDocument(app, createSwaggerConfig());
    const schemes = document.components?.securitySchemes ?? {};
    expect(document.paths['/api/posts/{id}'].patch).toBeDefined();
    expect(document.paths['/api/posts/{id}'].delete).toBeDefined();
    expect(document.paths['/api/comments/{id}'].patch).toBeDefined();
    expect(document.paths['/api/comments/{id}'].delete).toBeDefined();
    expect(schemes.access_token).toMatchObject({ type: 'apiKey', in: 'cookie', name: 'access_token' });
    expect(schemes.refresh_token).toMatchObject({ type: 'apiKey', in: 'cookie', name: 'refresh_token' });
    for (const item of Object.values(document.paths)) {
      for (const operation of Object.values(item)) {
        for (const requirement of operation?.security ?? []) {
          for (const name of Object.keys(requirement)) expect(schemes).toHaveProperty(name);
        }
      }
    }
  });
  it('sets secure cookies, authenticates /me and revokes logout sessions', async () => {
    const user = await register();
    const response = await login(user.email).expect(200);
    expect(response.body).not.toHaveProperty('accessToken');
    for (const cookie of response.headers['set-cookie'] as unknown as string[]) {
      expect(cookie).toContain('HttpOnly');
      expect(cookie).toContain('Secure');
      expect(cookie).toContain('SameSite=Strict');
    }
    const auth = cookies(response);
    await request(app.getHttpServer()).get('/api/auth/me').set('Cookie', auth).expect(200);
    await request(app.getHttpServer()).post('/api/auth/logout').set('Cookie', auth).expect(200);
    await request(app.getHttpServer()).get('/api/auth/me').set('Cookie', auth).expect(401);
  });
  it('uses the current role and rejects a newly suspended user', async () => {
    const user = await register('admin');
    const auth = cookies(await login(user.email).expect(200));
    await db.model('User').updateOne({ email: user.email }, { $set: { role: 'user' } });
    await request(app.getHttpServer()).post('/api/hotels').set('Cookie', auth).send({}).expect(403);
    await db.model('User').updateOne({ email: user.email }, { $set: { status: 'suspended' } });
    await request(app.getHttpServer()).get('/api/auth/me').set('Cookie', auth).expect(401);
    await login(user.email).expect(403);
  });
  it.each(['expiresAt', 'lastActivityAt'])('rejects a session whose %s is too old before TTL cleanup', async field => {
    const user = await register();
    const auth = cookies(await login(user.email).expect(200));
    await db.model('Session').updateMany({ user: user.id }, { $set: { [field]: new Date(Date.now() - 31 * 60_000) } });
    await request(app.getHttpServer()).get('/api/auth/me').set('Cookie', auth).expect(401);
  });
  it('keeps a normally rotated session usable', async () => {
    const user = await register();
    const auth = cookies(await login(user.email).expect(200));
    const rotated = await request(app.getHttpServer()).post('/api/auth/refresh').set('Cookie', auth).expect(200);
    const renewed = cookies(rotated);
    expect(renewed.find(cookie => cookie.startsWith('refresh_token='))).not.toBe(auth.find(cookie => cookie.startsWith('refresh_token=')));
    await request(app.getHttpServer()).get('/api/auth/me').set('Cookie', renewed).expect(200);
  });
  it('rotates a refresh token once under concurrent requests and retains replay revocation', async () => {
    const user = await register();
    const auth = cookies(await login(user.email).expect(200));
    const responses = await Promise.all([0, 1].map(() => request(app.getHttpServer())
      .post('/api/auth/refresh').set('Cookie', auth)));
    expect(responses.map(res => res.status).sort()).toEqual([200, 401]);
    const session = await db.model('Session').findOne({ user: user.id }).lean();
    expect(session?.revokedAt).toBeInstanceOf(Date);
    const winner = responses.find(res => res.status === 200)!;
    await request(app.getHttpServer()).get('/api/auth/me').set('Cookie', cookies(winner)).expect(401);
  });
  it('ACC-05: fifth consecutive failure locks the account and returns 423 with the lockout message; following attempt stays locked for 15 minutes', async () => {
    const user = await register();
    const started = Date.now();
    for (let i = 0; i < 4; i++) await login(user.email, 'WrongPassword123').expect(401);
    await login(user.email, 'WrongPassword123').expect(423);
    const stored = await db.model('User').findOne({ email: user.email }).select('+lockedUntil +failedLoginAttempts');
    expect(stored!.lockedUntil.getTime()).toBeGreaterThanOrEqual(started + 15 * 60_000);
    expect(stored!.lockedUntil.getTime()).toBeLessThanOrEqual(Date.now() + 15 * 60_000);
    expect(stored!.failedLoginAttempts).toBe(0);
    await login(user.email).expect(423);
    await db.model('User').updateOne({ email: user.email }, { $set: { lockedUntil: new Date(Date.now() - 1000), failedLoginAttempts: 2 } });
    await login(user.email).expect(200);
    const reset = await db.model('User').findOne({ email: user.email }).select('+lockedUntil +failedLoginAttempts');
    expect(reset!.failedLoginAttempts).toBe(0);
    expect(reset!.lockedUntil).toBeNull();
  });
  it('rejects invalid hotel images and geography without writes, and preserves moderator ownership', async () => {
    const admin = await register('admin');
    const adminCookies = cookies(await login(admin.email).expect(200));
    const country = await db.model('Country').create({ code: 'EG', name: 'Egypt', currency: 'EGP' });
    const other = await db.model('Country').create({ code: 'FR', name: 'France', currency: 'EUR' });
    const city = await db.model('City').create({ cityId: 'CAI', name: 'Cairo', countryCode: 'EG' });
    const payload = { name: 'Test Hotel', address: 'Cairo', city: String(city._id), country: String(country._id), starRating: 4 };
    const create = (body: object) => request(app.getHttpServer()).post('/api/hotels').set('Cookie', adminCookies).send(body);
    const nullImage = await create({ ...payload, images: null }).expect(400);
    expect(nullImage.body.errors.images).toBeDefined();
    await create({ ...payload, country: String(other._id) }).expect(400);
    await create({ ...payload, images: ['/api/uploads/hotel/00000000-0000-0000-0000-000000000000.png'] }).expect(400);
    expect(await db.model('Hotel').countDocuments()).toBe(0);
    const hotel = await create(payload).expect(201);
    const moderator = await register('moderator');
    const modCookies = cookies(await login(moderator.email).expect(200));
    const update = (body: object) => request(app.getHttpServer()).patch(`/api/hotels/${hotel.body.id}`).set('Cookie', modCookies).send(body);
    await update({ name: 'New hotel name' }).expect(403);
    await db.model('ModeratorAssignment').create({ moderatorId: moderator.id, providerId: hotel.body.id, providerType: 'hotel' });
    const invalidUpdate = await update({ images: null }).expect(400);
    expect(invalidUpdate.body.errors.images).toBeDefined();
    await update({ country: String(other._id) }).expect(400);
    await update({ description: 'Updated' }).expect(200);
  });
  it('serves saved image bytes with no-cache and returns 404 after deletion', async () => {
    const uploads = app.get(UploadsService);
    const buffer = await sharp({ create: { width: 2, height: 2, channels: 3, background: 'blue' } }).png().toBuffer();
    const [url] = await uploads.saveImages([{ buffer, size: buffer.length, originalname: 'test.png', mimetype: 'image/png' }], ImageCategory.HOTEL);
    const response = await request(app.getHttpServer()).get(url).expect(200);
    expect(response.headers['cache-control']).toBe('no-cache');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.body).toEqual(buffer);
    await uploads.deleteByUrl(url);
    await request(app.getHttpServer()).get(url).expect(404);
  });
});
