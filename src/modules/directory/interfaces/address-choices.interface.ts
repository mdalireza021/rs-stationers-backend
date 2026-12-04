/** A district or city as offered to customers. */
export interface DirectoryEntry {
  id: number;
  name: string;
}

/**
 * What a customer may pick for an address: every published district, and the
 * published cities of the chosen district (none when no district is chosen).
 */
export interface AddressChoices {
  districts: DirectoryEntry[];
  cities: DirectoryEntry[];
}
