/** Paging limits shared by every paged list. */
export const DEFAULT_PAGE_SIZE = 20;
export const MAX_PAGE_SIZE = 100;
/** Deep pages are slow (the database skips every earlier row); nobody pages this far. */
export const MAX_PAGE_NUMBER = 10_000;

/** Which page of a list to read; both start at 1. */
export interface PageRequest {
  pageNumber: number;
  pageSize: number;
}

/** One page of a list and the size of the whole list. */
export interface Page<T> {
  items: T[];
  totalCount: number;
}

/** How many items to skip to reach the page. */
export const skipOf = ({ pageNumber, pageSize }: PageRequest): number =>
  (pageNumber - 1) * pageSize;

/** How many pages `totalCount` items fill; 0 for none. */
export const totalPages = (totalCount: number, pageSize: number): number =>
  Math.ceil(totalCount / pageSize);
