# Setup, Docker, Production Deployment, Backup & Recovery Guide

## 1. Environment Configuration

Copy `.env.example` to `.env` (already pre-seeded with example placeholders in `.env`) and replace all secret and provider placeholders:
- `MONGODB_URI`, `POSTGRESQL_DATABASE_URL`, `REDIS_PASSWORD`, `RABBITMQ_URL`
- `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `OTP_HMAC_SECRET`, `INTERNAL_SERVICE_SECRET`, `ENCRYPTION_KEY`
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`
- Nepal gateways: `ESEWA_*`, `KHALTI_*`, `FONEPAY_*`
- `SMTP_*`, `SMS_*`

## 2. Local Development Commands

```bash
npm install
npm run prisma:generate
npm run prisma:migrate:deploy
npm run prisma:seed
npm run build:all
npm test
```

Start individual services in watch mode:
```bash
npm run start:gateway:dev
npm run start:identity
```

## 3. Docker Compose Startup

```bash
docker compose up -d --build
```
Only Nginx (`:80`) is exposed externally. PostgreSQL, MongoDB, Redis, RabbitMQ, Prometheus, and all internal microservices communicate solely on the private `shopixo-internal` bridge network.

## 4. Production Deployment Checklist
1. Store secrets in AWS Secrets Manager / Vault / GitHub Environments (never commit `.env`).
2. Enforce TLS termination at Nginx or cloud Load Balancer (`HTTPS` only).
3. Restrict `CORS_ALLOWED_ORIGINS` strictly to production storefront/dashboard domains.
4. Set `PAYMENT_MODE=production` and configure verified eSewa/Khalti/Fonepay merchant credentials.
5. Enable Prometheus scraping + Sentry (`SENTRY_DSN`).

## 5. Database Backup & Recovery

### PostgreSQL (Financial & Orders)
```bash
# Daily compressed logical backup
docker exec shopixo-postgres pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB" > backup_$(date +%F).dump

# Restore to target database
docker exec -i shopixo-postgres pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean < backup_YYYY-MM-DD.dump
```

### MongoDB (Catalog, Users, Profiles, Tickets)
```bash
# Backup
docker exec shopixo-mongodb mongodump --uri="$MONGODB_URI" --archive=/tmp/mongo.archive --gzip

# Restore
docker exec -i shopixo-mongodb mongorestore --uri="$MONGODB_URI" --archive=/tmp/mongo.archive --gzip --drop
```
