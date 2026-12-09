# Hybrid Database Architecture (PostgreSQL + MongoDB)

## 1. Storage Ownership Principle

- **PostgreSQL (`Prisma ORM`)** is the strict source of truth for **financial and critical transactional integrity**: Orders, Vendor Suborders, Inventory & Atomic Reservations, Payments, Webhooks, Refunds, Vendor Wallets/Ledgers/Settlements/Withdrawals, Delivery Wallets/Earnings/Payouts, COD Reconciliation, Transactional Outbox, Idempotency Keys, and Audit Records.
- **MongoDB (`Mongoose`)** stores **rich, flexible application & catalog entities**: Identity Users/Sessions/OAuth/OTP, Customer Profiles & Nepal Addresses, Vendor 7-step Applications & Stores, Products & Dynamic Variants, Cart/Wishlist/Coupons/Settings, Delivery Partner Profiles & Jobs, Support Tickets, Reviews, and Notifications.
- All monetary columns in PostgreSQL use `DECIMAL(14, 2)` (never `FLOAT`/`DOUBLE`).

## 2. MongoDB Collection Summary

- `identity_users`, `identity_oauth_accounts`, `identity_otp_verifications`, `identity_user_sessions`, `identity_role_permissions`
- `customer_profiles`, `customer_addresses`
- `vendor_applications`, `vendors`, `vendor_stores`
- `catalog_categories`, `catalog_brands`, `catalog_products`, `catalog_product_variants`
- `commerce_carts`, `commerce_wishlists`, `commerce_coupons`, `commerce_platform_settings`
- `logistics_delivery_partners`, `logistics_deliveries`
- `engagement_notifications`, `engagement_support_tickets`, `engagement_product_reviews`

## 3. PostgreSQL ER Diagram

```mermaid
erDiagram
  Order ||--|| DeliveryAddressSnapshot : has
  Order ||--|{ VendorSuborder : splits_into
  Order ||--|{ Payment : paid_by
  VendorSuborder ||--|{ OrderItem : contains
  VendorSuborder ||--|{ OrderStatusHistory : logs
  VendorSuborder ||--o| VendorSettlement : settles
  VendorSuborder ||--o| CodReconciliation : reconciles

  Inventory ||--|{ InventoryReservation : reserves
  Inventory ||--|{ InventoryMovement : tracks

  Payment ||--|{ PaymentAttempt : tries
  Payment ||--|{ PaymentWebhook : receives
  Payment ||--|{ PaymentRefund : refunds

  VendorWallet ||--|{ VendorLedgerEntry : records
  VendorWallet ||--|{ VendorWithdrawal : withdraws
  VendorWithdrawal ||--o| VendorPayout : executes

  DeliveryWallet ||--|{ DeliveryEarning : earns
  DeliveryWallet ||--|{ DeliveryLedgerEntry : records
  DeliveryWallet ||--|{ DeliveryWithdrawal : withdraws
  PayoutCycle ||--|{ DeliveryEarning : groups
  PayoutCycle ||--|{ DeliveryPayout : pays
```
