import { attributeValueKey } from './attribute-key.js';

describe('attributeValueKey', () => {
  it('sorts the values by attribute, then value', () => {
    expect(
      attributeValueKey([
        { attributeId: 3, valueId: 32 },
        { attributeId: 1, valueId: 12 },
        { attributeId: 3, valueId: 31 },
      ]),
    ).toBe('1:12|3:31|3:32');
  });

  it('is empty for no values', () => {
    expect(attributeValueKey([])).toBe('');
  });
});
