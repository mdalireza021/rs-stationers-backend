/** The part of a category the tree needs. */
export interface CategoryNode {
  id: string;
  parentId: string | null;
  status: 'ACTIVE' | 'INACTIVE';
}

/**
 * The categories customers may see: active, with every ancestor active. An
 * inactive category takes its subtree with it.
 */
export class CategoryTree<T extends CategoryNode> {
  private readonly byId: Map<string, T>;

  /** `rows` are the categories that are not deleted, in display order. */
  constructor(rows: readonly T[]) {
    const all = new Map(rows.map((row) => [row.id, row]));
    const shown = (row: T): boolean => {
      for (let node: T | undefined = row, depth = 0; node; depth++) {
        if (node.status !== 'ACTIVE' || depth > rows.length) return false;
        if (node.parentId === null) return true;
        node = all.get(node.parentId);
      }
      return false;
    };
    this.byId = new Map(rows.filter(shown).map((row) => [row.id, row]));
  }

  all(): T[] {
    return [...this.byId.values()];
  }

  get(id: string): T | undefined {
    return this.byId.get(id);
  }

  children(id: string | null): T[] {
    return this.all().filter((row) => row.parentId === id);
  }

  /** The category and everything below it. */
  subtreeIds(id: string): string[] {
    return [
      id,
      ...this.children(id).flatMap((child) => this.subtreeIds(child.id)),
    ];
  }

  /** From the top category down to this one; empty if it is not shown. */
  path(id: string): T[] {
    const node = this.byId.get(id);
    if (!node) return [];
    return [...(node.parentId ? this.path(node.parentId) : []), node];
  }
}
