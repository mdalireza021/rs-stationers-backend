/** A sorted copy, lowest `displayOrder` first; ties keep their stored order. */
export const byDisplayOrder = <T extends { displayOrder: number }>(
  items: readonly T[],
): T[] => [...items].sort((a, b) => a.displayOrder - b.displayOrder);
