import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { IdSequenceModule } from '../../database/id-sequence.module.js';
import { AdminTopicController } from './admin-topic.controller.js';
import { Topic, TopicSchema } from './schemas/topic.schema.js';
import { TopicAdminService } from './topic-admin.service.js';
import { TopicController } from './topic.controller.js';
import { TopicRepository } from './topic.repository.js';
import { TopicService } from './topic.service.js';

/** Content pages (topics), as nopCommerce's: About us, privacy notice, ... */
@Module({
  imports: [
    MongooseModule.forFeature([{ name: Topic.name, schema: TopicSchema }]),
    IdSequenceModule,
  ],
  controllers: [TopicController, AdminTopicController],
  providers: [TopicRepository, TopicService, TopicAdminService],
  // The seed script adds the default topics through the service; home page
  // slides link to topics.
  exports: [TopicAdminService, TopicRepository],
})
export class TopicModule {}
