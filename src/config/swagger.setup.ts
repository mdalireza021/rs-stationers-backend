import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import {
  API_TAGS,
  CLIENT_HEADERS,
  SECURITY_SCHEMES,
} from '../shared/constants/app.constants.js';

/**
 * Swagger UI's own files (swagger-ui-dist) are not packaged into the Vercel
 * function, so `/api/docs/swagger-ui.css` and the two bundles answer 404 there
 * and the page stays blank. They are loaded from a CDN instead, at the version
 * `@nestjs/swagger` ships (`npm ls swagger-ui-dist`). The CDN origin must also
 * be allowed by the Content-Security-Policy (`app.setup.ts`).
 */
export const SWAGGER_UI_CDN_ORIGIN = 'https://cdnjs.cloudflare.com';
const SWAGGER_UI_CDN = `${SWAGGER_UI_CDN_ORIGIN}/ajax/libs/swagger-ui/5.35.0`;

/** Registers Swagger UI at `path` and the OpenAPI JSON at `${path}-json`. */
export function setupSwagger(app: INestApplication, path: string): void {
  const builder = new DocumentBuilder()
    .setTitle('Rs Stationers API')
    .setDescription('Official REST API for Rs Stationers E-commerce Platform')
    .setVersion('1.0')
    .addApiKey(
      {
        type: 'apiKey',
        in: 'header',
        name: CLIENT_HEADERS.DEVICE_ID,
        description:
          'Required on every endpoint except health checks: a stable id of the calling device.',
      },
      SECURITY_SCHEMES.DEVICE_ID,
    )
    .addApiKey(
      {
        type: 'apiKey',
        in: 'header',
        name: CLIENT_HEADERS.TOKEN,
        description:
          'Customer JWT (HS256, `CustomerId` claim), sent only when the customer is signed in. Raw token, no `Bearer` prefix.',
      },
      SECURITY_SCHEMES.TOKEN,
    )
    .addBearerAuth(
      {
        type: 'http',
        scheme: 'bearer',
        description:
          'Scheduled jobs only: `Authorization: Bearer <CRON_SECRET>`, as Vercel Cron sends it.',
      },
      SECURITY_SCHEMES.CRON_SECRET,
    );

  builder.addTag(API_TAGS.HEALTH, 'Service availability and dependencies');
  builder.addTag(
    API_TAGS.HOME,
    'Mobile app landing, home page settings and featured products',
  );
  builder.addTag(
    API_TAGS.CUSTOMER,
    'Customer sign-in, account, password and address book',
  );
  builder.addTag(
    API_TAGS.PRODUCT,
    'Product details page and attribute selection',
  );
  builder.addTag(
    API_TAGS.SHOPPING_CART,
    'Shopping cart of a customer or guest',
  );
  builder.addTag(
    API_TAGS.WISHLIST,
    'Wishlist of a customer or guest: products saved to buy later',
  );
  builder.addTag(
    API_TAGS.CHECKOUT,
    'Checkout summary and placing an order (cash on delivery)',
  );
  builder.addTag(
    API_TAGS.APP_START,
    'Registers the phone for push notifications when the app starts',
  );
  builder.addTag(
    API_TAGS.ORDER,
    "The signed-in customer's orders: history, details, cancel and reorder",
  );
  builder.addTag(
    API_TAGS.CATALOG,
    'Category menu, category and brand pages, and product search',
  );
  builder.addTag(API_TAGS.DIRECTORY, 'Districts and cities for addresses');
  builder.addTag(
    API_TAGS.TOPICS,
    'Content pages such as About us and the privacy notice, for menus and the `/page/<seName>` pages',
  );
  builder.addTag(
    API_TAGS.ADMIN_CATEGORIES,
    'Categories. Requires the ManageCatalog permission.',
  );
  builder.addTag(
    API_TAGS.ADMIN_MANUFACTURERS,
    'Manufacturers (brands). Requires the ManageCatalog permission.',
  );
  builder.addTag(
    API_TAGS.ADMIN_PRODUCTS,
    'Products with their attributes, combinations, stock and publishing. Requires the ManageCatalog permission.',
  );
  builder.addTag(
    API_TAGS.ADMIN_CUSTOMERS,
    'Customers, their roles, activation and sign-in lockout. Requires the ManageCustomers permission.',
  );
  builder.addTag(
    API_TAGS.ADMIN_SHIPPING,
    'Shipping methods, their fixed charges and the districts they deliver to. Requires the ManageShipping permission.',
  );
  builder.addTag(
    API_TAGS.ADMIN_ATTRIBUTES,
    'Product attributes, their options, category assignments and specifications. Requires the ManageCatalog permission.',
  );
  builder.addTag(
    API_TAGS.ADMIN_VARIANTS,
    'Variant axes, the variant generator, variants and their images. Requires the ManageCatalog permission.',
  );
  builder.addTag(
    API_TAGS.ADMIN_VARIANT_PRICES,
    'Regular, sale and cost price of each variant. Requires the ManageCatalog permission.',
  );
  builder.addTag(
    API_TAGS.ADMIN_INVENTORY,
    'Stock, adjustments, movement history and reservations. Requires the ManageCatalog permission.',
  );
  builder.addTag(
    API_TAGS.ADMIN_BRANDS,
    'Brands of the new catalog. Requires the ManageCatalog permission.',
  );
  builder.addTag(
    API_TAGS.ADMIN_CATALOG_CATEGORIES,
    'Categories of the new catalog. Requires the ManageCatalog permission.',
  );
  builder.addTag(
    API_TAGS.ADMIN_CATALOG_PRODUCTS,
    'Products of the new catalog, their status and images. Requires the ManageCatalog permission.',
  );
  builder.addTag(
    API_TAGS.STOREFRONT,
    'Products, categories and brands of the new catalog, for the customer apps.',
  );
  builder.addTag(
    API_TAGS.ADMIN_ORDERS,
    'Orders: find them, process, ship, deliver, mark paid, cancel and add notes. Requires the ManageOrders permission.',
  );
  builder.addTag(
    API_TAGS.ADMIN_SETTINGS,
    'Store settings. Requires the ManageSettings permission.',
  );
  builder.addTag(
    API_TAGS.ADMIN_MESSAGE_QUEUE,
    'Emails in the outbox: queued, sent and failed, and sending one again. Requires the ManageMessageQueue permission.',
  );
  builder.addTag(
    API_TAGS.ADMIN_ACTIVITY_LOG,
    'What administrators changed, and when. Requires the ManageActivityLog permission.',
  );
  builder.addTag(
    API_TAGS.ADMIN_PICTURES,
    'Picture uploads for products and categories. Requires the ManageCatalog permission.',
  );
  builder.addTag(
    API_TAGS.ADMIN_DIRECTORY,
    'Districts and cities customers and shipping rates choose from. Requires the ManageDirectory permission.',
  );
  builder.addTag(
    API_TAGS.ADMIN_CURRENT_CARTS,
    "Customers' and guests' shopping carts and wishlists, as they are now. Requires the ManageCurrentCarts permission.",
  );
  builder.addTag(
    API_TAGS.ADMIN_MAINTENANCE,
    'Clean-up tasks and system information. Requires the ManageMaintenance permission.',
  );
  builder.addTag(
    API_TAGS.ADMIN_REPORTS,
    'The dashboard and reports on sales, customers and stock. Days, weeks (from Saturday), months and years are Dhaka time. Requires the ViewReports permission.',
  );
  builder.addTag(
    API_TAGS.ADMIN_TOPICS,
    'Content pages (topics) such as About us, with sanitized HTML bodies. Requires the ManageContent permission.',
  );
  builder.addTag(
    API_TAGS.ADMIN_HOME_SLIDERS,
    'The slides of the home page slider and where they lead. Whether the slider shows, and how fast, are app landing settings. Requires the ManageContent permission.',
  );
  builder.addTag(
    API_TAGS.ADMIN_MESSAGE_TEMPLATES,
    'How the emails the store sends are worded: a template with %Token% values per email. Without an active template the coded email is sent. Requires the ManageMessageTemplates permission.',
  );
  builder.addTag(
    API_TAGS.ADMIN_MOBILE_API,
    "The mobile app's configuration (ManageMobileApiConfiguration), registered devices (ManageMobileDevices) and the Firebase service account (ManageFirebaseServiceAccount).",
  );
  builder.addTag(
    API_TAGS.ADMIN_COUPONS,
    'Discount coupons: create, change, switch on and off, archive, and see their use. Requires the ManageCoupons permission.',
  );
  builder.addTag(
    API_TAGS.ADMIN_WIDGET_ZONES,
    'Widget zones: named, hand-picked and ordered product lists (Featured, Trending, Special offers...). Create and schedule zones, switch them on and off, assign, remove and reorder their products, and search products to assign. Requires the ManageContent permission.',
  );
  builder.addTag(
    API_TAGS.ADMIN_SYSTEM_BACKUPS,
    'Portable PostgreSQL backups (.dump, pg_dump custom format) of the DEVELOPMENT database, made by a worker and kept in private storage. Development and preview deployments only; 503 while SYSTEM_MANAGEMENT_ENABLED is off. Requires the system.database.backup permission.',
  );
  builder.addTag(
    API_TAGS.ADMIN_SYSTEM_RECOVERY,
    'Neon recovery points: branch copies of the development database. Deleting one needs the system.database.recovery.manage permission (super administrators).',
  );
  builder.addTag(
    API_TAGS.ADMIN_SYSTEM_RESTORE,
    'Restore the development database from an uploaded .dump, a recovery point or a Neon point in time. Super administrators only (system.database.restore); needs typed confirmation and the password.',
  );
  builder.addTag(
    API_TAGS.ADMIN_SYSTEM_JOBS,
    'History of backup, restore, recovery point and redeploy jobs, and which system integrations are set up. Requires the system.jobs.read permission.',
  );
  builder.addTag(
    API_TAGS.ADMIN_SYSTEM_APPLICATION,
    'Redeploy the development application on Vercel and watch the deployment. Redeploy is for super administrators (system.application.redeploy); it is a redeploy, not an operating system restart.',
  );
  builder.addTag(
    API_TAGS.ADMIN_PUSH,
    'Android push notifications over Firebase: campaigns to all devices, one device or one customer, campaign templates, the wording of order pushes, and the send history. Whether push is on at all is a push setting. Requires the ManagePush permission.',
  );
  builder.addTag(
    API_TAGS.JOBS,
    'Scheduled jobs, called by Vercel Cron with the CRON_SECRET.',
  );

  const documentFactory = () =>
    SwaggerModule.createDocument(app, builder.build());

  SwaggerModule.setup(path, app, documentFactory, {
    customSiteTitle: 'Rs Stationers API Docs',
    customCssUrl: `${SWAGGER_UI_CDN}/swagger-ui.min.css`,
    customJs: [
      `${SWAGGER_UI_CDN}/swagger-ui-bundle.min.js`,
      `${SWAGGER_UI_CDN}/swagger-ui-standalone-preset.min.js`,
    ],
    swaggerOptions: { persistAuthorization: true },
  });
}
