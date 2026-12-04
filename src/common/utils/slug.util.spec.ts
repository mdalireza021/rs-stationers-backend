import { slugify } from './slug.util.js';

describe('slugify', () => {
  it.each([
    ['Back to School', 'back-to-school'],
    ['  A5 / Spiral  Notebook! ', 'a5-spiral-notebook'],
    ['Café crème', 'café-crème'],
    ['স্কুল ব্যাগ', 'স্কুল-ব্যাগ'],
    ['কলম ২০২৬', 'কলম-২০২৬'],
    ['!!!', ''],
  ])('%s → %s', (text, slug) => {
    expect(slugify(text)).toBe(slug);
  });
});
