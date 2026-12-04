import { categories } from '../../../test/fixtures/catalog.fixtures.js';
import {
  buildCategoryTree,
  type CategoryNode,
  findCategoryPath,
  subtreeIds,
  wouldCreateCycle,
} from './category-tree.js';

/** The tree as names, for readable expectations. */
const names = (nodes: CategoryNode[]): unknown[] =>
  nodes.map((node) =>
    node.children.length > 0
      ? { [node.category.name]: names(node.children) }
      : node.category.name,
  );

describe('buildCategoryTree', () => {
  it('nests published categories in display order, hiding unpublished branches', () => {
    expect(names(buildCategoryTree(categories()))).toEqual([
      { Stationery: ['Notebooks', 'Erasers'] },
      'Footwear',
    ]);
  });

  it('breaks display order ties by name, and hides orphans', () => {
    const tree = buildCategoryTree([
      ...categories(),
      { ...categories()[1], categoryId: 9, name: 'Bags', displayOrder: 1 },
      {
        ...categories()[1],
        categoryId: 10,
        name: 'Lost',
        parentCategoryId: 99,
      },
    ]);
    expect(names(tree)).toEqual([
      { Stationery: ['Notebooks', 'Erasers'] },
      'Bags',
      'Footwear',
    ]);
  });

  it('survives a cycle in bad data', () => {
    const [stationery, footwear] = categories();
    const tree = buildCategoryTree([
      { ...stationery, parentCategoryId: 2 },
      { ...footwear, parentCategoryId: 1 },
    ]);
    expect(tree).toEqual([]);
  });
});

describe('findCategoryPath', () => {
  const tree = buildCategoryTree(categories());

  it('walks from the top-level category down', () => {
    expect(
      findCategoryPath(tree, 5)?.map((node) => node.category.name),
    ).toEqual(['Stationery', 'Erasers']);
  });

  it('does not find hidden or unknown categories', () => {
    expect(findCategoryPath(tree, 7)).toBeNull();
    expect(findCategoryPath(tree, 99)).toBeNull();
  });
});

it('lists a category with all its visible subcategories', () => {
  const [stationery] = buildCategoryTree(categories());
  expect(subtreeIds(stationery)).toEqual([1, 4, 5]);
});

describe('wouldCreateCycle', () => {
  it('refuses the category itself or one of its subcategories as its parent', () => {
    expect(wouldCreateCycle(categories(), 1, 1)).toBe(true);
    expect(wouldCreateCycle(categories(), 1, 7)).toBe(true);
    expect(wouldCreateCycle(categories(), 6, 7)).toBe(true);
  });

  it('allows any other parent', () => {
    expect(wouldCreateCycle(categories(), 7, 2)).toBe(false);
    expect(wouldCreateCycle(categories(), 4, 5)).toBe(false);
  });
});
