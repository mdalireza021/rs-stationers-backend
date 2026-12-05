import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { IdSequenceService } from './id-sequence.service.js';
import { Counter, CounterSchema } from './schemas/counter.schema.js';

/**
 * Public numeric ids for any feature module that needs them. Also exports the
 * `Counter` model, for features that keep another shared counter document.
 */
@Module({
  imports: [
    MongooseModule.forFeature([{ name: Counter.name, schema: CounterSchema }]),
  ],
  providers: [IdSequenceService],
  exports: [IdSequenceService, MongooseModule],
})
export class IdSequenceModule {}
