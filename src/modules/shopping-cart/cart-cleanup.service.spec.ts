import { CartStateRepository } from '../discount/cart-state.repository.js';
import { CartCleanupService } from './cart-cleanup.service.js';
import { ShoppingCartType } from './shopping-cart-type.js';
import { ShoppingCartRepository } from './shopping-cart.repository.js';

describe('CartCleanupService', () => {
  it('empties the cart and the wishlist and forgets the coupon codes', async () => {
    const cart = {
      deleteByOwner: vi.fn().mockResolvedValueOnce(2).mockResolvedValueOnce(3),
    };
    const states = { deleteByOwner: vi.fn() };
    const owner = { key: 'customer:7', customerId: 7, deviceId: null };
    const service = new CartCleanupService(
      cart as unknown as ShoppingCartRepository,
      states as unknown as CartStateRepository,
    );

    await expect(service.discard(owner)).resolves.toBe(5);

    expect(cart.deleteByOwner.mock.calls).toEqual([
      [owner, ShoppingCartType.ShoppingCart],
      [owner, ShoppingCartType.Wishlist],
    ]);
    expect(states.deleteByOwner).toHaveBeenCalledWith(owner);
  });
});
