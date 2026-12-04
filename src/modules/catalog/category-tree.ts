import type { Category } from './schemas/category.schema.js';

/** A category with its visible subcategories. */
export interface CategoryNode {
  category: Category;
  children: CategoryNode[];
}

const bySiblingOrder = (a: Category, b: Category): number =>
  a.displayOrder - b.displayOrder ||
  a.name.localeCompare(b.name) ||
  a.categoryId - b.categoryId;

/**
 * The categories customers see, as a tree: published ones whose parents are
 * all visible too, so an unpublished category hides its subcategories, as
 * in nopCommerce. A category whose parent is missing is hidden. Siblings are
 * in display order, then by name. `categories` are the stored, not deleted
 * ones; a cycle in bad data is cut where it starts again.
 */
export function buildCategoryTree(
  categories: readonly Category[],
): CategoryNode[] {
  const childrenOf = new Map<number | null, Category[]>();
  for (const category of categories) {
    if (!category.published || category.deleted) continue;
    const siblings = childrenOf.get(category.parentCategoryId) ?? [];
    siblings.push(category);
    childrenOf.set(category.parentCategoryId, siblings);
  }

  const visited = new Set<number>();
  const build = (parentId: number | null): CategoryNode[] =>
    (childrenOf.get(parentId) ?? [])
      .filter((category) => !visited.has(category.categoryId))
      .sort(bySiblingOrder)
      .map((category) => {
        visited.add(category.categoryId);
        return { category, children: build(category.categoryId) };
      });
  return build(null);
}

/** The path from a top-level category down to the category, or null. */
export function findCategoryPath(
  tree: readonly CategoryNode[],
  categoryId: number,
): CategoryNode[] | null {
  for (const node of tree) {
    if (node.category.categoryId === categoryId) return [node];
    const below = findCategoryPath(node.children, categoryId);
    if (below) return [node, ...below];
  }
  return null;
}

/** The category's id and those of all its visible subcategories. */
export function subtreeIds(node: CategoryNode): number[] {
  return [
    node.category.categoryId,
    ...node.children.flatMap((child) => subtreeIds(child)),
  ];
}

/**
 * Whether making `parentId` the parent of `categoryId` would put the category
 * under itself: `parentId` is the category or one of its subcategories.
 */
export function wouldCreateCycle(
  categories: readonly Category[],
  categoryId: number,
  parentId: number,
): boolean {
  const parentOf = new Map(
    categories.map((category) => [
      category.categoryId,
      category.parentCategoryId,
    ]),
  );
  const seen = new Set<number>();
  for (
    let current: number | null | undefined = parentId;
    current !== null && current !== undefined && !seen.has(current);
    current = parentOf.get(current)
  ) {
    if (current === categoryId) return true;
    seen.add(current);
  }
  return false;
}
