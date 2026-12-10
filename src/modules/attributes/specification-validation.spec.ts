import {
  validateSpecifications,
  type AllowedAttribute,
  type SpecificationInput,
} from './specification-validation.js';

const attribute = (
  code: number,
  inputType: AllowedAttribute['inputType'],
  extra: Partial<AllowedAttribute> = {},
): AllowedAttribute => ({
  id: `id-${code}`,
  code,
  name: `A${code}`,
  inputType,
  scope: 'PRODUCT_SPECIFICATION',
  required: false,
  options: new Map([
    [10, 'option-10'],
    [11, 'option-11'],
  ]),
  ...extra,
});

const allowed = [
  attribute(1, 'TEXT'),
  attribute(2, 'NUMBER'),
  attribute(3, 'BOOLEAN'),
  attribute(4, 'SELECT'),
  attribute(5, 'MULTI_SELECT'),
  attribute(6, 'SELECT', { scope: 'VARIANT_OPTION', required: true }),
];

const check = (...inputs: SpecificationInput[]) =>
  validateSpecifications(inputs, allowed);

describe('validateSpecifications', () => {
  it('stores each type in its own column', () => {
    const { rows, errors } = check(
      { attributeId: 1, textValue: '  Cotton ' },
      { attributeId: 2, numberValue: 6.5 },
      { attributeId: 3, booleanValue: false },
      { attributeId: 4, optionIds: [10] },
      { attributeId: 5, optionIds: [11, 10] },
    );

    expect(errors).toEqual([]);
    expect(rows).toEqual([
      expect.objectContaining({ attributeId: 'id-1', valueText: 'Cotton' }),
      expect.objectContaining({ attributeId: 'id-2', valueNumber: '6.5' }),
      expect.objectContaining({ attributeId: 'id-3', valueBoolean: false }),
      expect.objectContaining({ attributeId: 'id-4', optionId: 'option-10' }),
      expect.objectContaining({ attributeId: 'id-5', optionId: 'option-11' }),
      expect.objectContaining({ attributeId: 'id-5', optionId: 'option-10' }),
    ]);
  });

  it.each<[string, SpecificationInput, string]>([
    ['an unknown attribute', { attributeId: 9 }, 'is not assigned'],
    ['a variant option', { attributeId: 6, optionIds: [10] }, 'variant option'],
    ['no value', { attributeId: 1 }, 'takes textValue only'],
    ['the wrong type', { attributeId: 2, textValue: '6' }, 'numberValue only'],
    [
      'two values',
      { attributeId: 3, booleanValue: true, textValue: 'yes' },
      'booleanValue only',
    ],
    ['blank text', { attributeId: 1, textValue: '  ' }, 'characters'],
    ['too many decimals', { attributeId: 2, numberValue: 1.23456 }, 'decimals'],
    ['too large a number', { attributeId: 2, numberValue: 1e10 }, 'decimals'],
    [
      'two options of one',
      { attributeId: 4, optionIds: [10, 11] },
      'one option',
    ],
    ['no option', { attributeId: 5, optionIds: [] }, 'needs an option'],
    ['a repeated option', { attributeId: 5, optionIds: [10, 10] }, 'repeats'],
    ['a foreign option', { attributeId: 4, optionIds: [99] }, 'no option 99'],
  ])('refuses %s', (_, input, message) => {
    const { errors } = check(input);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain(message);
  });

  it('refuses an attribute given twice', () => {
    const { errors } = check(
      { attributeId: 1, textValue: 'a' },
      { attributeId: 1, textValue: 'b' },
    );
    expect(errors).toEqual(['A1 is given more than once']);
  });

  it('asks for required specifications, never for variant options', () => {
    const { errors } = validateSpecifications(
      [],
      [attribute(1, 'TEXT', { required: true }), allowed[5]],
    );
    expect(errors).toEqual(['A1 is required']);
  });
});
