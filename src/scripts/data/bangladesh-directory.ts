/**
 * Starter directory data: the 64 districts of Bangladesh (ids 1-64, in
 * alphabetical order, current official spellings) and the main areas of
 * Dhaka as its cities. More cities are added per district as delivery
 * coverage grows.
 */
export const DISTRICT_NAMES = [
  'Bagerhat',
  'Bandarban',
  'Barguna',
  'Barishal',
  'Bhola',
  'Bogura',
  'Brahmanbaria',
  'Chandpur',
  'Chapai Nawabganj',
  'Chattogram',
  'Chuadanga',
  "Cox's Bazar",
  'Cumilla',
  'Dhaka',
  'Dinajpur',
  'Faridpur',
  'Feni',
  'Gaibandha',
  'Gazipur',
  'Gopalganj',
  'Habiganj',
  'Jamalpur',
  'Jashore',
  'Jhalokati',
  'Jhenaidah',
  'Joypurhat',
  'Khagrachhari',
  'Khulna',
  'Kishoreganj',
  'Kurigram',
  'Kushtia',
  'Lakshmipur',
  'Lalmonirhat',
  'Madaripur',
  'Magura',
  'Manikganj',
  'Meherpur',
  'Moulvibazar',
  'Munshiganj',
  'Mymensingh',
  'Naogaon',
  'Narail',
  'Narayanganj',
  'Narsingdi',
  'Natore',
  'Netrokona',
  'Nilphamari',
  'Noakhali',
  'Pabna',
  'Panchagarh',
  'Patuakhali',
  'Pirojpur',
  'Rajbari',
  'Rajshahi',
  'Rangamati',
  'Rangpur',
  'Satkhira',
  'Shariatpur',
  'Sherpur',
  'Sirajganj',
  'Sunamganj',
  'Sylhet',
  'Tangail',
  'Thakurgaon',
] as const;

export const DHAKA_AREA_NAMES = [
  'Badda',
  'Banani',
  'Dhanmondi',
  'Gulshan',
  'Khilgaon',
  'Mirpur',
  'Mohammadpur',
  'Motijheel',
  'Tejgaon',
  'Uttara',
] as const;

export interface SeedDistrict {
  districtId: number;
  name: string;
}

export interface SeedCity {
  cityId: number;
  districtId: number;
  name: string;
}

export const SEED_DISTRICTS: readonly SeedDistrict[] = DISTRICT_NAMES.map(
  (name, index) => ({ districtId: index + 1, name }),
);

const DHAKA_DISTRICT_ID = DISTRICT_NAMES.indexOf('Dhaka') + 1;

export const SEED_CITIES: readonly SeedCity[] = DHAKA_AREA_NAMES.map(
  (name, index) => ({
    cityId: index + 1,
    districtId: DHAKA_DISTRICT_ID,
    name,
  }),
);
