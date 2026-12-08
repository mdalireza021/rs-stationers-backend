import { Module } from '@nestjs/common';
import { AdminPictureController } from './admin-picture.controller.js';
import { CloudinaryPictureStorage, PictureStorage } from './picture-storage.js';
import { PictureService } from './picture.service.js';

/** Picture uploads for the catalog admin, stored in Cloudinary. */
@Module({
  controllers: [AdminPictureController],
  providers: [
    PictureService,
    { provide: PictureStorage, useClass: CloudinaryPictureStorage },
  ],
})
export class PicturesModule {}
