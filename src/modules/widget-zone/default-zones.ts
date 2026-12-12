/** The zones the store starts with, as nopCommerce shops usually have. */
export const DEFAULT_ZONES = [
  {
    name: 'Featured Products',
    systemName: 'featured-products',
    description: 'Products the shop owner wants customers to see first.',
  },
  {
    name: 'Trending Products',
    systemName: 'trending-products',
    description: 'What customers are buying and talking about now.',
  },
  {
    name: 'Recommended Products',
    systemName: 'recommended-products',
    description: 'Products the shop owner recommends.',
  },
  {
    name: 'Best Sellers',
    systemName: 'best-sellers',
    description: 'The shop’s best-selling products.',
  },
  {
    name: 'New Arrivals',
    systemName: 'new-arrivals',
    description: 'The latest products in the shop.',
  },
  {
    name: 'Special Offers',
    systemName: 'special-offers',
    description: 'Products on offer.',
  },
] as const;
