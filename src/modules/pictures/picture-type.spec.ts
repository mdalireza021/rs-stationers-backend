import { detectPictureType, PictureType } from './picture-type.js';

const bytes = (...parts: (string | number[])[]) =>
  Buffer.concat(
    parts.map((part) =>
      typeof part === 'string'
        ? Buffer.from(part, 'latin1')
        : Buffer.from(part),
    ),
  );

describe('detectPictureType', () => {
  it.each([
    [PictureType.Jpeg, bytes([0xff, 0xd8, 0xff, 0xe0], 'JFIF')],
    [PictureType.Png, bytes([0x89], 'PNG', [0x0d, 0x0a, 0x1a, 0x0a, 0, 0])],
    [PictureType.Gif, bytes('GIF89a', [1, 0])],
    [PictureType.Gif, bytes('GIF87a')],
    [PictureType.Webp, bytes('RIFF', [0x24, 0, 0, 0], 'WEBPVP8 ')],
  ])('reads %s from the first bytes', (type, file) => {
    expect(detectPictureType(file)).toBe(type);
  });

  it.each([
    ['text', bytes('hello, world')],
    ['an SVG', bytes('<svg xmlns="http://www.w3.org/2000/svg"/>')],
    ['a WAV', bytes('RIFF', [0x24, 0, 0, 0], 'WAVEfmt ')],
    ['a cut-off PNG', bytes([0x89], 'PNG')],
    ['nothing', bytes()],
  ])('refuses %s', (_case, file) => {
    expect(detectPictureType(file)).toBeNull();
  });
});
