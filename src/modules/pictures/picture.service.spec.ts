import {
  BadGatewayException,
  BadRequestException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PictureStorage, PictureStorageError } from './picture-storage.js';
import { PictureType } from './picture-type.js';
import { PictureService } from './picture.service.js';

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]);
const stored = {
  publicId: 'rs-stationers/k3j9',
  imageUrl: 'https://cdn/image.png',
  thumbImageUrl: 'https://cdn/thumb.png',
  fullSizeImageUrl: 'https://cdn/full.png',
  width: 10,
  height: 20,
};

describe('PictureService', () => {
  let service: PictureService;
  const storage = { enabled: true, store: vi.fn() };

  beforeEach(async () => {
    vi.resetAllMocks();
    storage.enabled = true;
    const moduleRef = await Test.createTestingModule({
      providers: [
        PictureService,
        { provide: PictureStorage, useValue: storage },
      ],
    }).compile();
    service = moduleRef.get(PictureService);
  });

  it('stores a picture, typed by its content', async () => {
    storage.store.mockResolvedValue(stored);

    await expect(service.upload({ buffer: PNG, size: 9 })).resolves.toEqual({
      ...stored,
      contentType: PictureType.Png,
      size: 9,
    });
    expect(storage.store).toHaveBeenCalledWith({
      bytes: PNG,
      type: PictureType.Png,
    });
  });

  it.each([
    ['no file', undefined, 'No picture was sent'],
    [
      'an empty file',
      { buffer: Buffer.alloc(0), size: 0 },
      'No picture was sent',
    ],
    [
      'a text file',
      { buffer: Buffer.from('hello'), size: 5 },
      'The file is not a picture',
    ],
  ])('refuses %s', async (_case, file, message) => {
    await expect(service.upload(file)).rejects.toMatchObject({ message });
    await expect(service.upload(file)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(storage.store).not.toHaveBeenCalled();
  });

  it('is unavailable without a storage', async () => {
    storage.enabled = false;
    await expect(
      service.upload({ buffer: PNG, size: 9 }),
    ).rejects.toBeInstanceOf(ServiceUnavailableException);
  });

  it('passes on a picture the storage refused, and hides other failures', async () => {
    storage.store.mockRejectedValueOnce(
      new PictureStorageError('Invalid image file', true),
    );
    await expect(
      service.upload({ buffer: PNG, size: 9 }),
    ).rejects.toMatchObject({
      response: { errors: ['Invalid image file'] },
    });

    storage.store.mockRejectedValueOnce(
      new PictureStorageError('Invalid Signature', false),
    );
    const failure = service.upload({ buffer: PNG, size: 9 });
    await expect(failure).rejects.toBeInstanceOf(BadGatewayException);
    await expect(failure).rejects.toMatchObject({
      response: { errors: ['The picture storage did not answer; try again'] },
    });
  });
});
