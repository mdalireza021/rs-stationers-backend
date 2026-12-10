import { CategoryTree, type CategoryNode } from './category-tree.js';

const node = (
  id: string,
  parentId: string | null,
  status: CategoryNode['status'] = 'ACTIVE',
) => ({ id, parentId, status });

describe('CategoryTree', () => {
  const tree = new CategoryTree([
    node('a', null),
    node('b', 'a'),
    node('c', 'b'),
    node('d', 'a', 'INACTIVE'),
    node('e', 'd'),
  ]);

  it('hides an inactive category with its subtree', () => {
    expect(tree.all().map((n) => n.id)).toEqual(['a', 'b', 'c']);
    expect(tree.get('e')).toBeUndefined();
    expect(tree.path('e')).toEqual([]);
  });

  it('gives subtrees and breadcrumbs', () => {
    expect(tree.subtreeIds('a')).toEqual(['a', 'b', 'c']);
    expect(tree.path('c').map((n) => n.id)).toEqual(['a', 'b', 'c']);
  });
});
