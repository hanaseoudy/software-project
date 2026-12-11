import {
  BadRequestException,
  Injectable,
  NotFoundException,
  Optional,
  PayloadTooLargeException,
} from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { randomUUID } from 'crypto';
import { createReadStream, promises as fs } from 'fs';
import { mongo, type Connection } from 'mongoose';
import * as path from 'path';
import type { Readable } from 'stream';
import sharp from 'sharp';
import { ImageCategory, MAX_IMAGE_SIZE_BYTES, MAX_IMAGES } from './uploads.constants';

export interface UploadedImage {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const FILENAME_PATTERN = new RegExp(`^${UUID}\\.(jpg|png)$`);
const URL_PATTERN = new RegExp(`^/api/uploads/(post|activity|hotel|airline)/(${UUID}\\.(jpg|png))$`);

// Largest image (in pixels) we are willing to decode. A small, highly compressed PNG can
// declare huge dimensions; decoding it fully would allocate gigabytes of memory.
// 25 million pixels is about 5000 x 5000, larger than any normal photo.
export const MAX_IMAGE_PIXELS = 25_000_000;

/** GridFS bucket (collections uploads.files / uploads.chunks) that holds the image bytes. */
export const UPLOADS_BUCKET = 'uploads';

export interface StoredImage {
  stream: Readable;
  contentType: 'image/jpeg' | 'image/png';
  length?: number;
}

const contentTypeOf = (filename: string): StoredImage['contentType'] =>
  filename.endsWith('.png') ? 'image/png' : 'image/jpeg';

@Injectable()
export class UploadsService {
  private readonly root = path.resolve(process.env.UPLOADS_DIR ?? 'uploads');
  private bucketInstance?: mongo.GridFSBucket;

  /**
   * Images are stored in MongoDB GridFS when the app's database connection is available, so they
   * survive restarts and redeploys on hosts without a persistent disk (e.g. Render free plan).
   * Without a connection (plain `new UploadsService()` in unit tests) files go to UPLOADS_DIR.
   * Reads, existence checks and deletes also look in UPLOADS_DIR, so images saved on disk
   * before the switch keep working.
   */
  constructor(@Optional() @InjectConnection() private readonly connection?: Connection) {}

  private get bucket(): mongo.GridFSBucket | undefined {
    if (!this.connection?.db) return undefined;
    this.bucketInstance ??= new mongo.GridFSBucket(this.connection.db, { bucketName: UPLOADS_BUCKET });
    return this.bucketInstance;
  }

  private async findStored(category: ImageCategory, filename: string) {
    const bucket = this.bucket;
    if (!bucket) return null;
    return bucket.find({ filename: `${category}/${filename}` }).limit(1).next();
  }

  private async writeToBucket(bucket: mongo.GridFSBucket, key: string, buffer: Buffer, contentType: string) {
    const upload = bucket.openUploadStream(key, { metadata: { contentType } });
    await new Promise<void>((resolve, reject) => {
      upload.once('finish', () => resolve());
      upload.once('error', reject);
      upload.end(buffer);
    });
    return upload.id;
  }

  private async diskFileExists(category: ImageCategory, filename: string): Promise<boolean> {
    try {
      await fs.access(path.join(this.root, category, filename));
      return true;
    } catch {
      return false;
    }
  }

  /** Quick check of the first bytes of the file. */
  private detectType(buffer: Buffer): 'png' | 'jpg' | null {
    const isPng =
      buffer.length >= 8 &&
      buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    if (isPng) return 'png';
    const isJpg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    if (isJpg) return 'jpg';
    return null;
  }

  /** Full check: the image must open and decode completely (rejects corrupted or cut-off files). */
  private async validateImage(file: UploadedImage): Promise<'png' | 'jpg'> {
    const sig = this.detectType(file.buffer);
    if (!sig) throw new BadRequestException(`"${file.originalname}" must be a JPG or PNG image`);
    const corrupted = new BadRequestException(`"${file.originalname}" is corrupted or not a valid JPG/PNG image`);

    // 1. Read only the header (cheap) and check format and dimensions before decoding anything.
    let meta: sharp.Metadata;
    try {
      meta = await sharp(file.buffer).metadata();
    } catch {
      throw corrupted;
    }
    if (meta.format !== (sig === 'png' ? 'png' : 'jpeg') || !meta.width || !meta.height) throw corrupted;
    if (meta.width * meta.height > MAX_IMAGE_PIXELS) {
      throw new BadRequestException(
        `"${file.originalname}" is ${meta.width}x${meta.height} pixels; images can be at most 25 megapixels`,
      );
    }

    // 2. Decode the whole image to catch truncated or damaged data. limitInputPixels is a second guard.
    try {
      await sharp(file.buffer, { failOn: 'warning', limitInputPixels: MAX_IMAGE_PIXELS }).raw().toBuffer();
    } catch {
      throw corrupted;
    }
    return sig;
  }

  /** Validates ALL files first, then stores them (all or nothing). Returns the served URLs. */
  async saveImages(files: UploadedImage[] | undefined, category: ImageCategory): Promise<string[]> {
    if (!files || files.length === 0) throw new BadRequestException('No image was provided');

    const max = MAX_IMAGES[category];
    if (files.length > max) {
      throw new BadRequestException(`At most ${max} image(s) can be uploaded for ${category}`);
    }

    for (const file of files) {
      if (file.size > MAX_IMAGE_SIZE_BYTES) {
        throw new PayloadTooLargeException(`"${file.originalname}" is larger than 5 MB`);
      }
    }
    const types = await Promise.all(files.map((file) => this.validateImage(file)));

    const bucket = this.bucket;
    if (bucket) {
      const urls: string[] = [];
      const stored: mongo.ObjectId[] = [];
      try {
        for (let i = 0; i < files.length; i++) {
          const filename = `${randomUUID()}.${types[i]}`;
          stored.push(
            await this.writeToBucket(bucket, `${category}/${filename}`, files[i].buffer, contentTypeOf(filename)),
          );
          urls.push(`/api/uploads/${category}/${filename}`);
        }
      } catch (err) {
        await Promise.all(stored.map((id) => bucket.delete(id).catch(() => undefined)));
        throw err;
      }
      return urls;
    }

    const dir = path.join(this.root, category);
    await fs.mkdir(dir, { recursive: true });

    const urls: string[] = [];
    const written: string[] = [];
    try {
      for (let i = 0; i < files.length; i++) {
        const filename = `${randomUUID()}.${types[i]}`;
        const full = path.join(dir, filename);
        await fs.writeFile(full, files[i].buffer);
        written.push(full);
        urls.push(`/api/uploads/${category}/${filename}`);
      }
    } catch (err) {
      await Promise.all(written.map((p) => fs.unlink(p).catch(() => undefined)));
      throw err;
    }
    return urls;
  }

  /**
   * Feature modules call this, passing the owner's current image URLs, to enforce the limit across uploads.
   *
   * existingUrls: the record's current image URLs as plain strings. Hotels and activities store
   * string[] already; airlines pass [logoUrl] (or []); posts store { _id, url } objects, so pass
   * post.images.map((image) => image.url).
   *
   * This check alone is NOT safe against two uploads to the same record at the same time.
   * The caller must save the returned URLs with an atomic update that re-checks the count,
   * and delete the files if that update matches nothing, for example:
   *
   *   const urls = await uploads.saveForOwner(files, ImageCategory.HOTEL, hotel.images);
   *   const max = MAX_IMAGES[ImageCategory.HOTEL];
   *   const res = await hotelModel.updateOne(
   *     { _id: hotel._id, [`images.${max - urls.length}`]: { $exists: false } },
   *     { $push: { images: { $each: urls } } },
   *   );
   *   if (res.modifiedCount === 0) {
   *     await Promise.all(urls.map((url) => uploads.deleteByUrl(url)));
   *     throw new BadRequestException(`A hotel can have at most ${max} images`);
   *   }
   */
  async saveForOwner(
    files: UploadedImage[] | undefined,
    category: ImageCategory,
    existingUrls: string[] = [],
  ): Promise<string[]> {
    if (!files || files.length === 0) throw new BadRequestException('No image was provided');
    this.assertWithinLimit(category, existingUrls.length, files.length);
    return this.saveImages(files, category);
  }

  assertWithinLimit(category: ImageCategory, existingCount: number, newCount: number) {
    const max = MAX_IMAGES[category];
    if (existingCount + newCount > max) {
      throw new BadRequestException(
        `A ${category} can have at most ${max} image(s) (it already has ${existingCount})`,
      );
    }
  }

  /** Makes sure a URL was really created by this service. */
  isStoredUrl(category: ImageCategory, url: string): boolean {
    const m = URL_PATTERN.exec(url);
    return !!m && m[1] === category;
  }


async storedFileExists(
  category: ImageCategory,
  url: string,
): Promise<boolean> {
  const match = URL_PATTERN.exec(url);

  if (!match || match[1] !== category) {
    return false;
  }

  if (await this.findStored(category, match[2])) return true;
  return this.diskFileExists(category, match[2]);
}

  async deleteByUrl(url: string): Promise<void> {
    const match = URL_PATTERN.exec(url);
    if (!match) return;
    const bucket = this.bucket;
    if (bucket) {
      const files = await bucket.find({ filename: `${match[1]}/${match[2]}` }).toArray();
      for (const file of files) {
        try {
          await bucket.delete(file._id);
        } catch (err: any) {
          // Already removed by a concurrent delete.
          if (!/FileNotFound|File not found/i.test(String(err?.message ?? err))) throw err;
        }
      }
    }
    try {
      await fs.unlink(path.join(this.root, match[1], match[2]));
    } catch (err: any) {
      if (err.code !== 'ENOENT') throw err;
    }
  }

  async getFilePath(category: ImageCategory, filename: string): Promise<string> {
    if (!FILENAME_PATTERN.test(filename)) throw new NotFoundException('Image not found');
    const filePath = path.join(this.root, category, filename);
    try {
      await fs.access(filePath);
    } catch {
      throw new NotFoundException('Image not found');
    }
    return filePath;
  }

  /** Opens a stored image for serving: GridFS first, then an older copy in UPLOADS_DIR. 404 if neither. */
  async openImage(category: ImageCategory, filename: string): Promise<StoredImage> {
    if (!FILENAME_PATTERN.test(filename)) throw new NotFoundException('Image not found');
    const contentType = contentTypeOf(filename);
    const stored = await this.findStored(category, filename);
    if (stored) {
      return { stream: this.bucket!.openDownloadStream(stored._id), contentType, length: stored.length };
    }
    const filePath = await this.getFilePath(category, filename);
    const { size } = await fs.stat(filePath);
    return { stream: createReadStream(filePath), contentType, length: size };
  }
}
