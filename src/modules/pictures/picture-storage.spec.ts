import type { ConfigService } from '@nestjs/config';
import type {
  AppConfig,
  CloudinaryConfig,
} from '../../config/configuration.js';
import {
  CloudinaryPictureStorage,
  cloudinarySignature,
  PictureStorageError,
  withTransformation,
} from './picture-storage.js';
import { PictureType } from './picture-type.js';

const cloudinary: CloudinaryConfig = {
  cloudName: 'rs-cloud',
  apiKey: '1234',
  apiSecret: 'abcd',
  folder: 'rs-stationers',
};
const storageWith = (config: CloudinaryConfig | null) =>
  new CloudinaryPictureStorage({
    get: () => config,
  } as unknown as ConfigService<AppConfig, true>);
const SECURE_URL =
  'https://res.cloudinary.com/rs-cloud/image/upload/v1764936000/rs-stationers/k3j9.jpg';
const picture = {
  bytes: Buffer.from([0xff, 0xd8, 0xff]),
  type: PictureType.Jpeg,
};

describe('cloudinarySignature', () => {
  it('signs the sorted parameters with the secret', () => {
    // Cloudinary's documented example.
    expect(
      cloudinarySignature(
        {
          timestamp: 1315060510,
          public_id: 'sample_image',
          eager: 'w_400,h_300,c_pad|w_260,h_200,c_crop',
        },
        'abcd',
      ),
    ).toBe('bfd09f95f331f558cbd1320e67aa8d488770583e');
  });
});

describe('withTransformation', () => {
  it('adds a transformation to a delivery URL', () => {
    expect(withTransformation(SECURE_URL, 'c_limit,w_150')).toBe(
      'https://res.cloudinary.com/rs-cloud/image/upload/c_limit,w_150/v1764936000/rs-stationers/k3j9.jpg',
    );
  });
});

describe('CloudinaryPictureStorage', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    vi.useFakeTimers({
      now: new Date('2026-12-05T12:00:00Z'),
      toFake: ['Date'],
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('is off without CLOUDINARY_URL', async () => {
    const storage = storageWith(null);
    expect(storage.enabled).toBe(false);
    await expect(storage.store(picture)).rejects.toBeInstanceOf(
      PictureStorageError,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('uploads with a signature and returns the sizes', async () => {
    fetchMock.mockResolvedValue(
      Response.json({
        public_id: 'rs-stationers/k3j9',
        secure_url: SECURE_URL,
        width: 1200,
        height: 900,
      }),
    );
    const storage = storageWith(cloudinary);
    expect(storage.enabled).toBe(true);

    await expect(storage.store(picture)).resolves.toEqual({
      publicId: 'rs-stationers/k3j9',
      imageUrl: withTransformation(
        SECURE_URL,
        'c_limit,w_600,h_600,f_auto,q_auto',
      ),
      thumbImageUrl: withTransformation(
        SECURE_URL,
        'c_limit,w_150,h_150,f_auto,q_auto',
      ),
      fullSizeImageUrl: SECURE_URL,
      width: 1200,
      height: 900,
    });

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.cloudinary.com/v1_1/rs-cloud/image/upload');
    const form = init.body as FormData;
    const timestamp = Math.floor(Date.now() / 1000);
    expect(form.get('api_key')).toBe('1234');
    expect(form.get('folder')).toBe('rs-stationers');
    expect(form.get('timestamp')).toBe(String(timestamp));
    expect(form.get('signature')).toBe(
      cloudinarySignature({ folder: 'rs-stationers', timestamp }, 'abcd'),
    );
    const file = form.get('file') as Blob;
    expect(file.type).toBe('image/jpeg');
    expect(file.size).toBe(3);
    // The secret itself is never sent.
    expect([...form.values()]).not.toContain('abcd');
  });

  it.each([
    [
      400,
      { error: { message: 'Invalid image file' } },
      true,
      'Invalid image file',
    ],
    [
      401,
      { error: { message: 'Invalid Signature' } },
      false,
      'Invalid Signature',
    ],
    [500, null, false, 'Cloudinary answered 500'],
  ])('reports an answer %i', async (status, body, rejected, message) => {
    fetchMock.mockResolvedValue(
      new Response(body ? JSON.stringify(body) : 'oops', { status }),
    );
    await expect(storageWith(cloudinary).store(picture)).rejects.toMatchObject({
      message,
      rejected,
    });
  });

  it('reports a network failure', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    await expect(storageWith(cloudinary).store(picture)).rejects.toMatchObject({
      message: 'fetch failed',
      rejected: false,
    });
  });
});
