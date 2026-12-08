import {
  DISTRICT_NAMES,
  SEED_CITIES,
  SEED_DISTRICTS,
} from './bangladesh-directory.js';

describe('bangladesh directory seed data', () => {
  it('has the 64 districts once each, with ids 1 to 64', () => {
    expect(new Set(DISTRICT_NAMES).size).toBe(64);
    expect(SEED_DISTRICTS.map((d) => d.districtId)).toEqual(
      Array.from({ length: 64 }, (_, i) => i + 1),
    );
  });

  it('puts the starter cities in Dhaka with unique ids', () => {
    const dhaka = SEED_DISTRICTS.find((d) => d.name === 'Dhaka');
    expect(dhaka?.districtId).toBe(14);
    expect(SEED_CITIES.every((c) => c.districtId === 14)).toBe(true);
    expect(new Set(SEED_CITIES.map((c) => c.cityId)).size).toBe(
      SEED_CITIES.length,
    );
  });
});
