# System & Microservices Architecture (Shopixo Nepal)

## 1. High-Level System Architecture

```mermaid
flowchart LR
  WebCustomer["Customer Web (Next.js)"] --> Nginx
  WebVendor["Vendor Portal (Next.js)"] --> Nginx
  WebDelivery["Delivery Partner Portal (Next.js)"] --> Nginx
  WebAdmin["Superadmin & Support Panels (Next.js)"] --> Nginx
  FutureMobile["Future Android / iOS Apps"] --> Nginx

  Nginx["Nginx Reverse Proxy (:80/:443)"] --> Gateway["API Gateway (:3000)"]
  Nginx --> WS["Engagement WebSocket (:3010)"]

  Gateway --> Identity["identity-service (:3001)"]
  Gateway --> User["user-service (:3002)"]
  Gateway --> Seller["seller-service (:3003)"]
  Gateway --> Catalog["catalog-service (:3004)"]
  Gateway --> Commerce["commerce-service (:3005)"]
  Gateway --> Order["order-service (:3006)"]
  Gateway --> Inventory["inventory-service (:3007)"]
  Gateway --> Finance["finance-service (:3008)"]
  Gateway --> Logistics["logistics-service (:3009)"]
  Gateway --> Engagement["engagement-service (:3010)"]
```

## 2. Service Boundaries & Deployment Design

All 31 logical marketplace domains are organized into **11 independently deployable NestJS microservices** with zero cross-database shared access:

| Service | Port | Primary Domains | Owned Data Store |
| :--- | :--- | :--- | :--- |
| `api-gateway` | 3000 | Routing, JWT verification, HMAC context signing, Rate limiting, Circuit breaker | Redis |
| `identity-service` | 3001 | Google OAuth, Email OTP/Password, Refresh Rotation, Sessions, RBAC | MongoDB, Redis |
| `user-service` | 3002 | Customer Profiles, Nepal Addresses (Province/District/Ward/GPS) | MongoDB |
| `seller-service` | 3003 | 7-Step Vendor Onboarding, PAN/VAT KYC, Store Branches, Tenant Status | MongoDB, Cloudinary |
| `catalog-service` | 3004 | Categories, Brands, Products, Dynamic Variants, Moderation, Search | MongoDB, Redis |
| `commerce-service` | 3005 | Multi-vendor Cart, Wishlist, Coupons, Settings, Nepal COD Eligibility | MongoDB |
| `order-service` | 3006 | Parent Orders, Vendor Suborders, Checkout Saga, Cancellations, Returns | PostgreSQL |
| `inventory-service` | 3007 | Store+Variant Stock, Atomic Reservations, Movements, Low-Stock Events | PostgreSQL |
| `finance-service` | 3008 | eSewa/Khalti/Fonepay/COD Adapters, Refunds, Double-Entry Wallets, Fare Rules | PostgreSQL |
| `logistics-service` | 3009 | Delivery Partners, Geo Dispatch, Assignment Offers, Delivery OTP | MongoDB, Redis |
| `engagement-service` | 3010 | WebSocket/Email/SMS Notifications, Support + SLA, Reviews, Analytics, Audit | MongoDB, PostgreSQL |

## 3. Synchronous vs Asynchronous Service Communication

```mermaid
sequenceDiagram
  participant C as Customer
  participant GW as API Gateway
  participant OS as Order Service
  participant CS as Commerce Service
  participant IS as Inventory Service
  participant MQ as RabbitMQ
  participant LS as Logistics Service
  participant FS as Finance Service

  C->>GW: POST /api/v1/orders
  GW->>OS: Forward + signed x-internal-user-context
  OS->>CS: POST /checkout/quote (Nepal COD <=10km & <=NPR 5000)
  OS->>IS: POST /inventory/reserve (Serializable atomic stock check)
  OS->>OS: Persist Parent Order + VendorSuborders + Outbox (ACID)
  OS-->>MQ: Publish order.created
  Note over OS,LS: Vendor marks suborder READY_FOR_PICKUP
  OS-->>MQ: Publish order.ready_for_pickup
  LS->>LS: Redis GEO search + offer assignment
  LS-->>MQ: Publish delivery.completed (after OTP verified)
  FS->>FS: Calculate Asia/Kathmandu Day/Night + Distance-Slab Earning + Vendor Settlement
```
