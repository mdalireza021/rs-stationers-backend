import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { IdSequenceService } from './id-sequence.service.js';
import { Counter, CounterSchema } from './schemas/counter.schema.js';

/** Public numeric ids for any feature module that needs them. */
@Module({
  imports: [
    MongooseModule.forFeature([{ name: Counter.name, schema: CounterSchema }]),
  ],
  providers: [IdSequenceService],
  exports: [IdSequenceService],
})
export class IdSequenceModule {}
