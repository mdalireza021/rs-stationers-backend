import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import {
  API_TAGS,
  BEARER_AUTH_NAME,
} from '../shared/constants/app.constants.js';

/** Registers Swagger UI at `path` and the OpenAPI JSON at `${path}-json`. */
export function setupSwagger(app: INestApplication, path: string): void {
  const builder = new DocumentBuilder()
    .setTitle('Rs Stationers API')
    .setDescription('Official REST API for Rs Stationers E-commerce Platform')
    .setVersion('1.0')
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        bearerFormat: 'JWT',
        description: 'Access token sent as `Authorization: Bearer <token>`.',
      },
      BEARER_AUTH_NAME,
    );

  builder.addTag(API_TAGS.HEALTH, 'Service availability and dependencies');
  builder.addTag(API_TAGS.HOME, 'Mobile app landing and home page settings');

  const documentFactory = () =>
    SwaggerModule.createDocument(app, builder.build());

  SwaggerModule.setup(path, app, documentFactory, {
    customSiteTitle: 'Rs Stationers API Docs',
    swaggerOptions: { persistAuthorization: true },
  });
}
