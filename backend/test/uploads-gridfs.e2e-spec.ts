import { Test } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import { getConnectionToken } from '@nestjs/mongoose';
import { Connection } from 'mongoose';
import request from 'supertest';
import { randomUUID } from 'crypto';
import { mkdir, rm, writeFile, access } from 'fs/promises';
import { tmpdir } from 'os';
import * as path from 'path';
import sharp from 'sharp';
import { AppModule } from '../src/app.module';
import { ImageCategory } from '../src/uploads/uploads.constants';
import { UploadedImage, UploadsService } from '../src/uploads/uploads.service';

// GEN-08: images are kept in MongoDB GridFS so they survive restarts on hosts without a persistent disk.
// setup-e2e.ts refuses remote databases before AppModule is imported.
describe('Uploads stored in GridFS (GEN-08)', () => {
  let app: INestApplication;
  let connection: Connection;
  let uploads: UploadsService;
  let png: UploadedImage;
  let jpg: UploadedImage;
  const uploadsDir = () => path.resolve(process.env.UPLOADS_DIR!);
  const exists = (p: string) => access(p).then(() => true, () => false);

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api');
    await app.init();
    connection = app.get<Connection>(getConnectionToken());
    uploads = app.get(UploadsService);
    const pngBuffer = await sharp({ create: { width: 3, height: 2, channels: 3, background: 'blue' } }).png().toBuffer();
    png = { buffer: pngBuffer, size: pngBuffer.length, mimetype: 'image/png', originalname: 'a.png' };
    const jpgBuffer = await sharp(pngBuffer).jpeg().toBuffer();
    jpg = { buffer: jpgBuffer, size: jpgBuffer.length, mimetype: 'image/jpeg', originalname: 'b.jpg' };
  });

  afterAll(async () => {
    if (connection?.db && connection.db.databaseName === process.env.E2E_DATABASE_NAME) await connection.db.dropDatabase();
    await app?.close();
    const directory = process.env.UPLOADS_DIR;
    if (directory && path.dirname(directory) === tmpdir() && path.basename(directory).startsWith('travel-uploads-e2e-')) {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it('stores images in the database (not on disk) and serves them with the right type', async () => {
    const [pngUrl, jpgUrl] = await uploads.saveImages([png, jpg], ImageCategory.HOTEL);
    expect(pngUrl).toMatch(/^\/api\/uploads\/hotel\/[0-9a-f-]{36}\.png$/);
    expect(jpgUrl).toMatch(/\.jpg$/);

    const files = await connection.db!.collection('uploads.files').find().toArray();
    expect(files.map((f) => f.filename).sort()).toEqual([pngUrl, jpgUrl].map((u) => u.replace('/api/uploads/', '')).sort());
    expect(await exists(path.join(uploadsDir(), 'hotel', path.basename(pngUrl)))).toBe(false);

    expect(await uploads.storedFileExists(ImageCategory.HOTEL, pngUrl)).toBe(true);
    expect(await uploads.storedFileExists(ImageCategory.POST, pngUrl)).toBe(false);

    const served = await request(app.getHttpServer()).get(pngUrl).buffer(true).parse((res, cb) => {
      const chunks: Buffer[] = [];
      res.on('data', (c: Buffer) => chunks.push(c));
      res.on('end', () => cb(null, Buffer.concat(chunks)));
    }).expect(200);
    expect(served.headers['content-type']).toBe('image/png');
    expect(served.headers['x-content-type-options']).toBe('nosniff');
    expect(Buffer.compare(served.body, png.buffer)).toBe(0);

    const servedJpg = await request(app.getHttpServer()).get(jpgUrl).expect(200);
    expect(servedJpg.headers['content-type']).toBe('image/jpeg');
  });

  it('a stored image survives a new service instance (e.g. after a restart)', async () => {
    const [url] = await uploads.saveImages([png], ImageCategory.POST);
    const fresh = new UploadsService(connection);
    expect(await fresh.storedFileExists(ImageCategory.POST, url)).toBe(true);
  });

  it('deletes images from the database; serving them afterwards is a 404', async () => {
    const [url] = await uploads.saveImages([png], ImageCategory.ACTIVITY);
    await uploads.deleteByUrl(url);
    expect(await uploads.storedFileExists(ImageCategory.ACTIVITY, url)).toBe(false);
    expect(await connection.db!.collection('uploads.files').countDocuments({ filename: url.replace('/api/uploads/', '') })).toBe(0);
    await request(app.getHttpServer()).get(url).expect(404);
    await expect(uploads.deleteByUrl(url)).resolves.toBeUndefined();
  });

  it('still serves, recognises and deletes images saved on disk before the switch', async () => {
    const filename = `${randomUUID()}.png`;
    const file = path.join(uploadsDir(), 'airline', filename);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, png.buffer);
    const url = `/api/uploads/airline/${filename}`;

    expect(await uploads.storedFileExists(ImageCategory.AIRLINE, url)).toBe(true);
    const served = await request(app.getHttpServer()).get(url).expect(200);
    expect(served.headers['content-type']).toBe('image/png');
    await uploads.deleteByUrl(url);
    expect(await exists(file)).toBe(false);
    await request(app.getHttpServer()).get(url).expect(404);
  });

  it('rejects invalid names and unknown categories', async () => {
    await request(app.getHttpServer()).get('/api/uploads/hotel/not-a-uuid.png').expect(404);
    await request(app.getHttpServer()).get(`/api/uploads/hotel/${randomUUID()}.png`).expect(404);
    await request(app.getHttpServer()).get(`/api/uploads/secret/${randomUUID()}.png`).expect(400);
  });
});
