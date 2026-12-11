import { Controller, Get, Param, ParseEnumPipe, Res } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { pipeline } from 'stream';
import { ImageCategory } from './uploads.constants';
import { UploadsService } from './uploads.service';

@ApiTags('Uploads')
@Controller('uploads')
export class UploadsController {
  constructor(private readonly uploadsService: UploadsService) {}

  @Get(':category/:filename')
  @ApiOperation({
    summary: 'GEN-08: serve a stored image by URL',
    description:
      'Public. Returns the JPG/PNG bytes of an image uploaded through the platform. Images are kept in the database (GridFS), so they survive server restarts; images saved on disk before that still load.',
  })
  @ApiParam({ name: 'category', enum: ImageCategory })
  @ApiParam({ name: 'filename', description: 'Stored file name: <uuid>.jpg or <uuid>.png', example: '0b8e6f1c-3b52-4c8e-9a41-5f6a9c1d2e33.jpg' })
  @ApiResponse({ status: 200, description: 'The image (image/jpeg or image/png)' })
  @ApiResponse({ status: 404, description: 'No such image, or an invalid file name' })
  async serve(
    @Param('category', new ParseEnumPipe(ImageCategory)) category: ImageCategory,
    @Param('filename') filename: string,
    @Res() res: Response,
  ) {
    const image = await this.uploadsService.openImage(category, filename);
    res.setHeader('Content-Type', image.contentType);
    if (image.length !== undefined) res.setHeader('Content-Length', String(image.length));
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'no-cache');
    pipeline(image.stream, res, (err) => {
      // Headers are already sent, so the only option on a read error is to cut the response.
      if (err) res.destroy(err);
    });
  }
}
