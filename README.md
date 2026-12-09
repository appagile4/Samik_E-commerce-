# Shopixo Nepal — Multi-Vendor E-Commerce & Hyperlocal Delivery Microservices Backend

Production-grade NestJS microservices backend built specifically for the Nepal marketplace (`NPR`, `Asia/Kathmandu`, `+977`, Nepal PAN/VAT, Province/District/Municipality/Ward addresses, eSewa/Khalti/Fonepay/COD adapters, configurable <= 10 km & <= NPR 5,000 COD rules, double-entry vendor & delivery wallets, and distance-slab + day/night delivery earnings).

## Architecture Overview

- **11 Deployable Services**: `api-gateway`, `identity-service`, `user-service`, `seller-service`, `catalog-service`, `commerce-service`, `order-service`, `inventory-service`, `finance-service`, `logistics-service`, `engagement-service`.
- **15 Shared Libraries**: `common`, `config`, `database`, `mongodb`, `postgresql`, `redis`, `rabbitmq`, `authentication`, `authorization`, `validation`, `logging`, `exception-handling`, `event-contracts`, `cloudinary`, `monitoring`.
- **Hybrid Persistence**: PostgreSQL (`Prisma`) for orders, inventory reservations, payments, and double-entry ledgers; MongoDB (`Mongoose`) for profiles, KYC onboarding, catalog/variants, carts, delivery jobs, tickets, and notifications.

See `docs/` for complete architecture diagrams, database ERDs, security model, RabbitMQ event contracts, and backup/recovery guides.
