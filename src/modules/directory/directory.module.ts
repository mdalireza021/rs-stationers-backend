import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { IdSequenceModule } from '../../database/id-sequence.module.js';
import { DirectoryController } from './directory.controller.js';
import { DirectoryRepository } from './directory.repository.js';
import { DirectoryService } from './directory.service.js';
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
  ],
  controllers: [DirectoryController],
  providers: [DirectoryService, DirectoryRepository],
  // Customer profiles, addresses and shipping check against it; the
  // directory admin edits it.
  exports: [DirectoryService, DirectoryRepository],
})
export class DirectoryModule {}
