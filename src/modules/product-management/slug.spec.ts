import { checkSlug, slugFromName } from './slug.js';

describe('catalog slugs', () => {
  it('numbers a slug that is taken', async () => {
    const taken = () => Promise.resolve(['gel-pen', 'gel-pen-2']);
    await expect(slugFromName('Gel Pen!', taken)).resolves.toBe('gel-pen-3');
  });

  it('falls back when a name has no letters', async () => {
    await expect(slugFromName('!!!', () => Promise.resolve([]))).resolves.toBe(
      'item',
    );
  });

  it('accepts only a slug', () => {
    expect(checkSlug('স্কুল-ব্যাগ')).toBe('স্কুল-ব্যাগ');
    for (const bad of ['Gel', 'a b', 'a--b', '-a', 'a/b', '']) {
      expect(() => checkSlug(bad)).toThrow();
    }
  });
});
