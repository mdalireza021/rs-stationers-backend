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

/** Names of districts and cities by id, for showing saved addresses. */
export interface DirectoryNames {
  districts: ReadonlyMap<number, string>;
  cities: ReadonlyMap<number, string>;
}
