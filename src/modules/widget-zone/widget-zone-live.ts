import type { ZoneRow } from './widget-zone.repository.js';

/** Whether customers see the zone at `at`. */
export const isLive = (zone: ZoneRow, at: Date): boolean =>
  zone.isActive &&
  (zone.startsAt === null || zone.startsAt <= at) &&
  (zone.endsAt === null || zone.endsAt > at);
