# Samik Shopping — Marketplace Finance, Returns, Logistics, Compensation & Ads Architecture

## 1. Microservices & Port Allocation
| Service | Default Port | Database Ownership |
|---|---|---|
| `api-gateway` | `3000` | Stateless JWT Verification, Rate Limiting & HMAC Service Signing |
| `identity-service` | `3001` | MongoDB (`users`, `sessions`, `otps`, `role_configs`) + RBAC Permissions |
| `user-service` | `3002` | MongoDB (`profiles`, `addresses`) |
| `seller-service` | `3003` | MongoDB (`vendors`, `vendor_applications`, `stores`) + PostgreSQL Bank/Agreement sync |
| `catalog-service` | `3004` | MongoDB (`categories`, `brands`, `products`) |
| `commerce-service` | `3005` | MongoDB (`carts`, `wishlists`, `coupons`, `platform_settings`) |
| `order-service` | `3006` | PostgreSQL (`Order`, `VendorSuborder`, `OrderItem`, `ReturnPolicyConfig`, `ReturnRequest`, `ReturnInspection`, `ReplacementExchangeRequest`) |
| `inventory-service` | `3007` | PostgreSQL (`Inventory`, `InventoryReservation`, `InventoryMovement`, `StockAdjustment`) |
| `finance-service` | `3008` | PostgreSQL Exclusively (`Payment`, `PaymentGatewayConfig`, `FinancialAccount`, `LedgerTransaction`, `LedgerEntry`, `CommissionConfig`, `MarketplaceChargeConfig`, `VendorSettlement`, `PayoutBatch`, `PaymentRefund`, `RefundApprovalRule`, `CodReconciliation`, `DeliveryCompensationRule`, `DeliveryIncentiveCampaign`, `DeliveryWallet`, `AdAccount`, `AdPricingRule`, `AdCampaign`, `AdBillingEvent`, `AdInvoice`, `PolicyDocumentVersion`, `UserPolicyConsent`, `MakerCheckerRequest`) |
| `logistics-service` | `3009` | MongoDB (`logistics_delivery_partners`, `logistics_partner_applications`, `logistics_deliveries`, `logistics_warehouses`) + Redis GEO |
| `engagement-service` | `3010` | MongoDB (`notifications`, `engagement_notification_templates`, `engagement_ad_creatives`, `support_tickets`, `reviews`, `questions`) + Socket.IO |

## 2. Asynchronous RabbitMQ Exchanges & Queues
- Exchange: `shopixo.domain.events` (Topic)
- Queues:
  - `finance.domain-events`: Consumes `payment.success`, `order.paid`, `delivery.completed` -> posts balanced double-entry GL journals, updates delivered suborder settlement holds (`DEFAULT_SETTLEMENT_HOLD_DAYS`), calculates delivery compensation Models A–G & incentives, and initializes COD liability records.
  - `order.domain-events`: Consumes `delivery.partner_assigned`, `delivery.picked_up`, `delivery.completed` -> advances both forward order delivery states and reverse return pickup states (`PICKUP_ASSIGNED` -> `PICKED_UP` -> `INSPECTION_PENDING`).
  - `logistics.domain-events`: Consumes `order.ready_for_pickup`, `return.approved` -> triggers nearest-rider geo dispatch (`DISPATCH_SEARCH_RADIUS_KM`, `DISPATCH_OFFER_TIMEOUT_SEC`).
  - `engagement.notifications`: Consumes all payment, return, refund, replacement, delivery partner, ad billing, payout, and policy events -> persists in-app notifications, emits real-time Socket.IO events, and dispatches SMTP/SMS alerts when configured.

## 3. Payment Gateways, Webhooks & Credentials Safety
- Supported Gateways: `ESEWA`, `KHALTI`, `FONEPAY`, `RAZORPAY` (`UPI`, `CREDIT_CARD`, `DEBIT_CARD`, `NET_BANKING`), `CASHFREE`, `PAYU`, and `COD`.
- Unconfigured merchant keys (`example_*` or blank) fail closed with HTTP 400 (`PAYMENT_PROVIDER_NOT_CONFIGURED`). No fake payment confirmations exist.
- Webhook endpoints (`/api/v1/payments/webhooks/:provider`) are public, signature-verified with `timingSafeEqual`/HMAC, and idempotently deduplicated via `PaymentWebhook.eventKey`.

## 4. Database Backup & Recovery Strategy
- **PostgreSQL (Supabase)**: Automated daily PITR / `pg_dump` backups prior to Prisma schema changes (`npx prisma db push`). Reconcile ledger integrity via invariant `SUM(LedgerEntry.debitAmount) === SUM(LedgerEntry.creditAmount)`.
- **MongoDB**: Nightly `mongodump` snapshots of operational collections. Sensitive KYC/bank numbers are masked (`****1234`) in API responses and uploaded under private/signed Cloudinary parameters.

## 5. Swagger API Documentation
Each microservice mounts interactive Swagger documentation at `http://localhost:<PORT>/docs`.
