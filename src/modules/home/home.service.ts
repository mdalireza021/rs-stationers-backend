import { DEFAULT_SUCCESS_MESSAGE } from '../../shared/constants/app.constants.js';
import { Injectable } from '@nestjs/common';
import type { ClientInfo } from '../../common/interfaces/client-info.interface.js';
import type { CustomerTokenClaims } from '../auth/interfaces/authenticated-customer.interface.js';
import { CatalogService } from '../catalog/catalog.service.js';
import type { ProductOverviewListResponseDto } from '../catalog/dto/product-overview.dto.js';
import { SettingsService } from '../settings/settings.service.js';
import { CartOwnerService } from '../shopping-cart/cart-owner.service.js';
import { ShoppingCartType } from '../shopping-cart/shopping-cart-type.js';
import { ShoppingCartRepository } from '../shopping-cart/shopping-cart.repository.js';
import type { AppLandingSettingsResponseDto } from './dto/app-landing-settings.dto.js';
import { toAppLandingSettings } from './home.constants.js';

@Injectable()
export class HomeService {
  constructor(
    private readonly catalog: CatalogService,
    private readonly settings: SettingsService,
    private readonly cartOwners: CartOwnerService,
    private readonly carts: ShoppingCartRepository,
  ) {}

  /**
   * The featured products, as nopCommerce's home page products. Empty while
   * the app landing setting `showFeaturedProducts` is off.
   */
  async getFeaturedProducts(): Promise<ProductOverviewListResponseDto> {
    const { appLanding } = await this.settings.getSettings();
    return {
      Data: appLanding.showFeaturedProducts
        ? await this.catalog.featuredProducts()
        : [],
      Message: DEFAULT_SUCCESS_MESSAGE,
      ErrorList: [''],
    };
  }

  /**
   * Landing settings in the mobile app's `Data` / `Message` / `ErrorList`
   * envelope, from the storefront and app landing settings an administrator
   * saved (defaults for any never saved), with the number of items in the
   * caller's shopping cart and wishlist: the signed-in customer's, or the
   * guest's of the `deviceId`.
   * @throws UnauthorizedException for a Token that outlived its account.
   */
  async getAppLandingSettings(
    session: CustomerTokenClaims | null | undefined,
    client: ClientInfo | undefined,
  ): Promise<AppLandingSettingsResponseDto> {
    const owner = await this.cartOwners.forRequest(session, client);
    const [{ storefront, appLanding }, shoppingCart, wishlist] =
      await Promise.all([
        this.settings.getSettings(),
        this.carts.countProducts(owner, ShoppingCartType.ShoppingCart),
        this.carts.countProducts(owner, ShoppingCartType.Wishlist),
      ]);
    return {
      Data: toAppLandingSettings(storefront, appLanding, {
        shoppingCart,
        wishlist,
      }),
      Message: DEFAULT_SUCCESS_MESSAGE,
      ErrorList: [''],
    };
  }
}
