/**
 * The values a customer enters about themselves. Store settings (which
 * fields are shown or required, district and city lists) are not part of it.
 */
export interface CustomerProfile {
  email: string | null;
  gender: string | null;
  firstName: string | null;
  lastName: string | null;
  /** ISO 8601 date-time, as the client sent it. */
  dateOfBirth: string | null;
  streetAddress: string | null;
  zipPostalCode: string | null;
  area: string | null;
  districtId: number | null;
  cityId: number | null;
  phone: string | null;
  newsletter: boolean | null;
}
