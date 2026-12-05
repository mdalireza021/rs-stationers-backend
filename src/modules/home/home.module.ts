import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { HomeController } from './home.controller.js';
import { HomeService } from './home.service.js';

@Module({
  // The featured products, and the settings behind the landing settings.
  imports: [CatalogModule, SettingsModule],
  controllers: [HomeController],
  providers: [HomeService],
})
export class HomeModule {}
