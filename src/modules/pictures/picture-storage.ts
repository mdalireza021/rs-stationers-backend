import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type {
  AppConfig,
  CloudinaryConfig,
} from '../../config/configuration.js';
import type { PictureType } from './picture-type.js';

/** A stored picture and the URLs of its sizes. */
export interface StoredPicture {
  /** The picture's id in the storage. */
  publicId: string;
  /** Product page size: at most 600 × 600. */
  imageUrl: string;
  /** Lists and the cart: at most 150 × 150. */
  thumbImageUrl: string;
  /** The picture as uploaded. */
  fullSizeImageUrl: string;
  width: number;
  height: number;
}

/** The storage refused the picture (`rejected`) or could not be reached. */
export class PictureStorageError extends Error {
  constructor(
    message: string,
    readonly rejected: boolean,
  ) {
    super(message);
  }
}

/** Where uploaded pictures go. */
export abstract class PictureStorage {
  /** Whether a storage is configured. */
  abstract readonly enabled: boolean;

  abstract store(picture: {
    bytes: Uint8Array;
    type: PictureType;
  }): Promise<StoredPicture>;
}

/**
 * A Cloudinary API signature: SHA-1 of the parameters sorted by name, as
 * `a=1&b=2`, followed by the API secret.
 */
export function cloudinarySignature(
  params: Readonly<Record<string, string | number>>,
  apiSecret: string,
): string {
  const signed = Object.keys(params)
    .sort()
    .map((name) => `${name}=${params[name]}`)
    .join('&');
  return createHash('sha1').update(`${signed}${apiSecret}`).digest('hex');
}

/** A Cloudinary delivery URL with a transformation, e.g. `c_limit,w_150`. */
export const withTransformation = (url: string, transformation: string) =>
  url.replace('/image/upload/', `/image/upload/${transformation}/`);

const IMAGE_SIZE = 'c_limit,w_600,h_600,f_auto,q_auto';
const THUMB_SIZE = 'c_limit,w_150,h_150,f_auto,q_auto';
const UPLOAD_TIMEOUT_MS = 20_000;

interface CloudinaryUploadResult {
  public_id: string;
  secure_url: string;
  width: number;
  height: number;
}

/**
 * Stores pictures in Cloudinary with a signed upload (CLOUDINARY_URL), in
 * the CLOUDINARY_FOLDER folder. Sizes are Cloudinary transformations of the
 * one stored picture, made when first requested.
 */
@Injectable()
export class CloudinaryPictureStorage extends PictureStorage {
  private readonly config: CloudinaryConfig | null;

  constructor(config: ConfigService<AppConfig, true>) {
    super();
    this.config = config.get('pictures.cloudinary', { infer: true });
  }

  get enabled(): boolean {
    return this.config !== null;
  }

  async store(picture: {
    bytes: Uint8Array;
    type: PictureType;
  }): Promise<StoredPicture> {
    const config = this.config;
    if (!config) throw new PictureStorageError('Not configured', false);

    const params = {
      folder: config.folder,
      timestamp: Math.floor(Date.now() / 1000),
    };
    const form = new FormData();
    // A copy: Blob takes only bytes backed by a plain ArrayBuffer.
    const bytes = new Uint8Array(picture.bytes);
    form.append('file', new Blob([bytes], { type: picture.type }));
    form.append('api_key', config.apiKey);
    form.append('folder', params.folder);
    form.append('timestamp', String(params.timestamp));
    form.append('signature', cloudinarySignature(params, config.apiSecret));

    let response: Response;
    try {
      response = await fetch(
        `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/image/upload`,
        {
          method: 'POST',
          body: form,
          signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
        },
      );
    } catch (error) {
      throw new PictureStorageError(
        error instanceof Error ? error.message : String(error),
        false,
      );
    }

    const body = (await response.json().catch(() => null)) as
      (CloudinaryUploadResult & { error?: { message?: string } }) | null;
    if (!response.ok || !body?.secure_url) {
      const message =
        body?.error?.message ?? `Cloudinary answered ${response.status}`;
      // 400: Cloudinary could not use the file. Anything else is on our side
      // (credentials) or theirs.
      throw new PictureStorageError(message, response.status === 400);
    }
    return {
      publicId: body.public_id,
      imageUrl: withTransformation(body.secure_url, IMAGE_SIZE),
      thumbImageUrl: withTransformation(body.secure_url, THUMB_SIZE),
      fullSizeImageUrl: body.secure_url,
      width: body.width,
      height: body.height,
    };
  }
}
