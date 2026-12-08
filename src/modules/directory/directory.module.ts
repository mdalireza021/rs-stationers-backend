import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { IdSequenceModule } from '../../database/id-sequence.module.js';
import { SettingsModule } from '../settings/settings.module.js';
import { AddressModelService } from './address-model.service.js';
import { DirectoryController } from './directory.controller.js';
import { DirectoryRepository } from './directory.repository.js';
import { DirectoryService } from './directory.service.js';
import { DistrictController } from './district.controller.js';
import { City, CitySchema } from './schemas/city.schema.js';
import { District, DistrictSchema } from './schemas/district.schema.js';

/** Districts and cities of Bangladesh, as nopCommerce's Directory. */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: District.name, schema: DistrictSchema },
      { name: City.name, schema: CitySchema },
    ]),
    // Ids of districts and cities administrators add.
    IdSequenceModule,
    // Address forms follow the address settings.
    SettingsModule,
  ],
  controllers: [DirectoryController, DistrictController],
  providers: [DirectoryService, DirectoryRepository, AddressModelService],
  // Customer profiles, addresses and shipping check against it; the
  // directory admin edits it.
  exports: [DirectoryService, DirectoryRepository, AddressModelService],
})
export class DirectoryModule {}
