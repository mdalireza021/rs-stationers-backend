import { Module } from '@nestjs/common';
import { IdSequenceService } from './id-sequence.service.js';

/** Public numeric ids for any feature module that needs them. */
@Module({
  providers: [IdSequenceService],
  exports: [IdSequenceService],
})
export class IdSequenceModule {}
