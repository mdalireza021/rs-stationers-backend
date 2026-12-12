import { Module, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter.js';
import { ClientHeadersGuard } from './common/guards/client-headers.guard.js';
import { ResponseTransformInterceptor } from './common/interceptors/response-transform.interceptor.js';
import configuration from './config/configuration.js';
import { validateEnvironment } from './config/validation.schema.js';
import { DatabaseModule } from './database/database.module.js';
import { ActivityLogModule } from './modules/activity-log/activity-log.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { AttributesModule } from './modules/attributes/attributes.module.js';
import { VariantsModule } from './modules/variants/variants.module.js';
import { VariantPricingModule } from './modules/variant-pricing/variant-pricing.module.js';
import { InventoryModule } from './modules/inventory/inventory.module.js';
import { ProductManagementModule } from './modules/product-management/product-management.module.js';
import { StorefrontModule } from './modules/storefront/storefront.module.js';
import { CouponModule } from './modules/coupon/coupon.module.js';
import { CatalogModule } from './modules/catalog/catalog.module.js';
import { CustomerModule } from './modules/customer/customer.module.js';
import { DirectoryAdminModule } from './modules/directory/directory-admin.module.js';
import { MobileApiModule } from './modules/mobile-api/mobile-api.module.js';
import { PushModule } from './modules/push/push.module.js';
import { MaintenanceModule } from './modules/maintenance/maintenance.module.js';
import { DirectoryModule } from './modules/directory/directory.module.js';
import { EmailModule } from './modules/email/email.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { WidgetZoneModule } from './modules/widget-zone/widget-zone.module.js';
import { HomeModule } from './modules/home/home.module.js';
import { ProductModule } from './modules/product/product.module.js';
import { RateLimitModule } from './modules/rate-limit/rate-limit.module.js';
import { SecurityModule } from './modules/security/security.module.js';
import { SettingsModule } from './modules/settings/settings.module.js';
import { ShippingModule } from './modules/shipping/shipping.module.js';
import { OrderModule } from './modules/order/order.module.js';
import { PicturesModule } from './modules/pictures/pictures.module.js';
import { ShoppingCartModule } from './modules/shopping-cart/shopping-cart.module.js';
import { WishlistModule } from './modules/wishlist/wishlist.module.js';
import { ReportModule } from './modules/report/report.module.js';
import { TopicModule } from './modules/topic/topic.module.js';
import { SystemModule } from './modules/system/system.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      load: [configuration],
      validate: validateEnvironment,
    }),
    DatabaseModule,
    AuthModule,
    SecurityModule,
    // Counts the requests of routes marked @RateLimit().
    RateLimitModule,
    // Records changes made through admin routes.
    ActivityLogModule,
    // Feature modules
    HealthModule,
    HomeModule,
    DirectoryModule,
    CustomerModule,
    CatalogModule,
    AttributesModule,
    VariantsModule,
    VariantPricingModule,
    InventoryModule,
    ProductManagementModule,
    StorefrontModule,
    ProductModule,
    ShoppingCartModule,
    WishlistModule,
    SettingsModule,
    ShippingModule,
    OrderModule,
    CouponModule,
    WidgetZoneModule,
    SystemModule,
    EmailModule,
    PicturesModule,
    DirectoryAdminModule,
    MaintenanceModule,
    ReportModule,
    TopicModule,
    MobileApiModule,
    PushModule,
  ],
  providers: [
    // Requires the deviceId header on every route without @SkipDeviceId().
    { provide: APP_GUARD, useClass: ClientHeadersGuard },
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
    { provide: APP_INTERCEPTOR, useClass: ResponseTransformInterceptor },
  ],
})
export class AppModule {}
