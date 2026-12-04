import { Module } from '@nestjs/common';
import { CatalogModule } from '../catalog/catalog.module.js';
import { HomeController } from './home.controller.js';
import { HomeService } from './home.service.js';

@Module({
  // For the featured products.
  imports: [CatalogModule],
  controllers: [HomeController],
  providers: [HomeService],
})
export class HomeModule {}
