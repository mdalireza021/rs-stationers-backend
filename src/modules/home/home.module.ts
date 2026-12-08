import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { IdSequenceModule } from '../../database/id-sequence.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { ShoppingCartModule } from '../shopping-cart/shopping-cart.module.js';
import { TopicModule } from '../topic/topic.module.js';
import { AdminHomeSliderController } from './admin-home-slider.controller.js';
import { HomeController } from './home.controller.js';
import { HomeSliderAdminService } from './home-slider-admin.service.js';
import { HomeSliderRepository } from './home-slider.repository.js';
import { HomeSliderService } from './home-slider.service.js';
import { HomeService } from './home.service.js';
import { HomeSlider, HomeSliderSchema } from './schemas/home-slider.schema.js';
import { SliderLinkResolver } from './slider-link-resolver.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: HomeSlider.name, schema: HomeSliderSchema },
    ]),
    // Ids of new slides.
    IdSequenceModule,
    // The featured products, and the items slides lead to.
    CatalogModule,
    // The landing settings, the slider's among them.
    SettingsModule,
    // The caller's cart and wishlist counts.
    ShoppingCartModule,
    // Slides may lead to a topic.
    TopicModule,
  ],
  controllers: [HomeController, AdminHomeSliderController],
  providers: [
    HomeService,
    HomeSliderRepository,
    HomeSliderService,
    HomeSliderAdminService,
    SliderLinkResolver,
  ],
})
export class HomeModule {}
