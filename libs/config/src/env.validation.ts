import * as Joi from 'joi';

export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string()
    .valid('development', 'test', 'staging', 'production')
    .default('development'),
  APP_NAME: Joi.string().default('Shopixo Nepal Marketplace'),
  APP_TIMEZONE: Joi.string().default('Asia/Kathmandu'),
  APP_CURRENCY: Joi.string().default('NPR'),
  APP_COUNTRY_CODE: Joi.string().default('NP'),
  APP_CALLING_CODE: Joi.string().default('+977'),

  API_GATEWAY_PORT: Joi.number().port().default(3000),
  IDENTITY_SERVICE_PORT: Joi.number().port().default(3001),
  USER_SERVICE_PORT: Joi.number().port().default(3002),
  SELLER_SERVICE_PORT: Joi.number().port().default(3003),
  CATALOG_SERVICE_PORT: Joi.number().port().default(3004),
  COMMERCE_SERVICE_PORT: Joi.number().port().default(3005),
  ORDER_SERVICE_PORT: Joi.number().port().default(3006),
  INVENTORY_SERVICE_PORT: Joi.number().port().default(3007),
  FINANCE_SERVICE_PORT: Joi.number().port().default(3008),
  LOGISTICS_SERVICE_PORT: Joi.number().port().default(3009),
  ENGAGEMENT_SERVICE_PORT: Joi.number().port().default(3010),

  IDENTITY_SERVICE_URL: Joi.string().uri().default('http://localhost:3001'),
  USER_SERVICE_URL: Joi.string().uri().default('http://localhost:3002'),
  SELLER_SERVICE_URL: Joi.string().uri().default('http://localhost:3003'),
  CATALOG_SERVICE_URL: Joi.string().uri().default('http://localhost:3004'),
  COMMERCE_SERVICE_URL: Joi.string().uri().default('http://localhost:3005'),
  ORDER_SERVICE_URL: Joi.string().uri().default('http://localhost:3006'),
  INVENTORY_SERVICE_URL: Joi.string().uri().default('http://localhost:3007'),
  FINANCE_SERVICE_URL: Joi.string().uri().default('http://localhost:3008'),
  LOGISTICS_SERVICE_URL: Joi.string().uri().default('http://localhost:3009'),
  ENGAGEMENT_SERVICE_URL: Joi.string().uri().default('http://localhost:3010'),

  CORS_ALLOWED_ORIGINS: Joi.string().default('http://localhost:3100'),
  PUBLIC_APP_URL: Joi.string().uri().default('http://localhost:3100'),
  API_BASE_URL: Joi.string().uri().default('http://localhost:3000/api/v1'),

  MONGODB_URI: Joi.string().required(),
  POSTGRESQL_DATABASE_URL: Joi.string().required(),
  /** Used instead of POSTGRESQL_DATABASE_URL by the running services when set. */
  DATABASE_URL: Joi.string().allow('').default(''),
  /** Direct (not pooled) address, needed by Prisma migrations only. */
  DIRECT_URL: Joi.string().allow('').default(''),
  /** API docs are off in production unless this is true. */
  ENABLE_API_DOCS: Joi.boolean().default(false),
  /** Lets /metrics be read through nginx with "Authorization: Bearer <token>". */
  METRICS_TOKEN: Joi.string().allow('').default(''),

  REDIS_HOST: Joi.string().default('localhost'),
  REDIS_PORT: Joi.number().port().default(6379),
  REDIS_PASSWORD: Joi.string().allow('').default(''),
  REDIS_DB: Joi.number().min(0).max(15).default(0),

  RABBITMQ_URL: Joi.string().required(),
  RABBITMQ_EXCHANGE: Joi.string().default('shopixo.domain.events'),

  JWT_ACCESS_SECRET: Joi.string().min(32).required(),
  JWT_REFRESH_SECRET: Joi.string().min(32).required(),
  JWT_ACCESS_EXPIRY: Joi.string().default('15m'),
  JWT_REFRESH_EXPIRY: Joi.string().default('7d'),
  OTP_HMAC_SECRET: Joi.string().min(16).required(),
  INTERNAL_SERVICE_SECRET: Joi.string().min(16).required(),
  ENCRYPTION_KEY: Joi.string().min(16).required(),

  GOOGLE_CLIENT_ID: Joi.string().allow('').default(''),
  GOOGLE_CLIENT_SECRET: Joi.string().allow('').default(''),
  GOOGLE_CALLBACK_URL: Joi.string().allow('').default(''),
  GOOGLE_ANDROID_CLIENT_ID: Joi.string().allow('').default(''),
  GOOGLE_IOS_CLIENT_ID: Joi.string().allow('').default(''),

  FIREBASE_SERVICE_ACCOUNT_PATH: Joi.string().allow('').default(''),
  FIREBASE_PROJECT_ID: Joi.string().allow('').default(''),
  FIREBASE_WEB_VAPID_KEY: Joi.string().allow('').default(''),
  APNS_KEY_PATH: Joi.string().allow('').default(''),
  APNS_KEY_ID: Joi.string().allow('').default(''),
  APNS_TEAM_ID: Joi.string().allow('').default(''),
  APNS_BUNDLE_ID: Joi.string().allow('').default('com.samik.app'),
  APNS_PRODUCTION: Joi.boolean().default(false),
  WEB_PUSH_PUBLIC_KEY: Joi.string().allow('').default(''),
  WEB_PUSH_PRIVATE_KEY: Joi.string().allow('').default(''),
  WEB_PUSH_SUBJECT: Joi.string().allow('').default('mailto:support@shopixo.com.np'),

  CLOUDINARY_CLOUD_NAME: Joi.string().allow('').default(''),
  CLOUDINARY_API_KEY: Joi.string().allow('').default(''),
  CLOUDINARY_API_SECRET: Joi.string().allow('').default(''),
  CLOUDINARY_PUBLIC_FOLDER: Joi.string().default('shopixo/public'),
  CLOUDINARY_PRIVATE_FOLDER: Joi.string().default('shopixo/kyc-documents'),

  PAYMENT_MODE: Joi.string().valid('dummy', 'sandbox', 'production').default('sandbox'),
  ESEWA_MERCHANT_CODE: Joi.string().allow('').default(''),
  ESEWA_SECRET_KEY: Joi.string().allow('').default(''),
  ESEWA_BASE_URL: Joi.string().allow('').default(''),
  KHALTI_SECRET_KEY: Joi.string().allow('').default(''),
  KHALTI_BASE_URL: Joi.string().allow('').default(''),
  FONEPAY_MERCHANT_CODE: Joi.string().allow('').default(''),
  FONEPAY_SECRET_KEY: Joi.string().allow('').default(''),
  FONEPAY_BASE_URL: Joi.string().allow('').default(''),

  DEFAULT_COD_ENABLED: Joi.boolean().default(true),
  DEFAULT_COD_MAX_DISTANCE_KM: Joi.number().positive().default(10),
  DEFAULT_COD_MAX_ORDER_AMOUNT: Joi.number().positive().default(5000),
  DEFAULT_COD_MAX_ITEM_AMOUNT: Joi.number().positive().default(5000),
  DEFAULT_PLATFORM_COMMISSION_PERCENT: Joi.number().min(0).max(100).default(10),
  ROUTING_OSRM_BASE_URL: Joi.string().allow('').default('http://router.project-osrm.org'),
  GOOGLE_MAPS_SERVER_API_KEY: Joi.string().allow('').default(''),
  DISPATCH_SEARCH_RADIUS_KM: Joi.number().positive().default(8),
  DISPATCH_OFFER_TIMEOUT_SEC: Joi.number().positive().default(45),
  PARTNER_HEARTBEAT_TIMEOUT_SEC: Joi.number().positive().default(180),
  DELIVERY_BATCH_MAX_ORDERS: Joi.number().positive().default(4),
  DELIVERY_BATCH_MAX_DETOUR_KM: Joi.number().positive().default(3.5),

  LOG_LEVEL: Joi.string().valid('fatal', 'error', 'warn', 'info', 'debug', 'trace').default('info'),
  SENTRY_DSN: Joi.string().allow('').default(''),
  PROMETHEUS_METRICS_ENABLED: Joi.boolean().default(true),
  RATE_LIMIT_TTL_SECONDS: Joi.number().positive().default(60),
  RATE_LIMIT_MAX_REQUESTS: Joi.number().positive().default(120),
});
