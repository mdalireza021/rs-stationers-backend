import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { AdminPictureDto } from './dto/admin-picture.dto.js';
import { PictureStorage, PictureStorageError } from './picture-storage.js';
import { detectPictureType } from './picture-type.js';

/** The largest picture accepted: Vercel takes request bodies up to 4.5 MB. */
export const MAX_PICTURE_BYTES = 4 * 1024 * 1024;

/** The parts of a multipart file the upload uses. */
export interface UploadedPictureFile {
  buffer: Buffer;
  size: number;
}

const NOT_STORED = 'The picture could not be stored';

/** Uploads pictures for products, categories and manufacturers. */
@Injectable()
export class PictureService {
  private readonly logger = new Logger(PictureService.name);

  constructor(private readonly storage: PictureStorage) {}

  /**
   * Checks the file is a JPEG, PNG, WebP or GIF picture and stores it.
   * Returns its URLs, to put on a product's pictures or a category.
   */
  async upload(
    file: UploadedPictureFile | undefined,
  ): Promise<AdminPictureDto> {
    if (!this.storage.enabled) {
      throw new ServiceUnavailableException({
        message: 'Picture uploads are not available',
        errors: ['Set CLOUDINARY_URL to store pictures'],
      });
    }
    if (!file || file.size === 0) {
      throw new BadRequestException({
        message: 'No picture was sent',
        errors: ['Send the picture as the multipart field "file"'],
      });
    }
    const type = detectPictureType(file.buffer);
    if (!type) {
      throw new BadRequestException({
        message: 'The file is not a picture',
        errors: ['Send a JPEG, PNG, WebP or GIF picture'],
      });
    }

    try {
      const stored = await this.storage.store({ bytes: file.buffer, type });
      return { ...stored, contentType: type, size: file.size };
    } catch (error) {
      if (error instanceof PictureStorageError && error.rejected) {
        throw new BadRequestException({
          message: NOT_STORED,
          errors: [error.message],
        });
      }
      this.logger.error('Picture storage failed', {
        error: error instanceof Error ? error.message : String(error),
      });
      throw new BadGatewayException({
        message: NOT_STORED,
        errors: ['The picture storage did not answer; try again'],
      });
    }
  }
}
