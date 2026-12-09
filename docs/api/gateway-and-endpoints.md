# API Gateway & REST Endpoint Reference (`/api/v1`)

The public entry point is **`api-gateway`** (`http://localhost:3000` locally, or behind Nginx on port `80`).
Every microservice exposes interactive Swagger/OpenAPI docs at `/docs` and `/docs-json`.

## Route Directory

| Public Prefix | Target Microservice | Auth Required | Notes |
| :--- | :--- | :--- | :--- |
| `/api/v1/auth/**` | `identity-service` | Public / Mixed | Google OAuth token, Email OTP, Password login, Refresh, Sessions |
| `/api/v1/rbac/**` | `identity-service` | Superadmin | Role permissions & staff assignment |
| `/api/v1/users/**`, `/api/v1/addresses/**` | `user-service` | Bearer JWT | Customer profiles & Nepal addresses |
| `/api/v1/seller/register`, `/api/v1/seller/verify-email/**`, `/api/v1/seller/verify-mobile/**`, `/api/v1/seller/verification-state` | `identity-service` | Mixed (`register`/`verify-*` public, `verification-state` Bearer JWT) | Seller Hub registration + independent Email & Mobile 6-digit OTP verification |
| `/api/v1/seller/**` | `seller-service` | Bearer JWT | 12-step Seller Hub onboarding, encrypted bank details, private KYC docs, agreements, submit |
| `/api/v1/vendors/**`, `/api/v1/stores/**` | `seller-service` | Bearer JWT (`stores/public` public) | Legacy 7-step KYC onboarding + active storefront management |
| `/api/v1/admin/sellers/**`, `/api/v1/admin/products/**`, `/api/v1/admin/orders/**`, `/api/v1/admin/deliveries/**`, `/api/v1/admin/finance/**`, `/api/v1/admin/support/**` | Multiple (`3003/3004/3006/3008/3009/3010`) | Bearer JWT (Admin RBAC) | Admin Seller KYC approval/rejection/suspend, product moderation, orders, fleet, settlements & support |
| `/api/v1/products/**`, `/api/v1/categories/**`, `/api/v1/brands/**` | `catalog-service` | Mixed (`*/public` public) | Products, dynamic variants, search & moderation |
| `/api/v1/cart/**`, `/api/v1/wishlist/**`, `/api/v1/checkout/**`, `/api/v1/promotions/**`, `/api/v1/settings/**` | `commerce-service` | Bearer JWT (`settings/public` public) | Multi-vendor cart, checkout quote, Nepal COD rules |
| `/api/v1/orders/**`, `/api/v1/returns/**` | `order-service` | Bearer JWT | Parent orders, vendor suborders, cancellations, returns |
| `/api/v1/inventory/**` | `inventory-service` | Bearer JWT | Stock management & atomic reservations |
| `/api/v1/payments/**`, `/api/v1/wallets/**`, `/api/v1/payouts/**`, `/api/v1/commissions/**`, `/api/v1/fare-rules/**` | `finance-service` | Bearer JWT (`payments/webhooks/*` signed) | eSewa/Khalti/Fonepay/COD, refunds, double-entry wallets, fare rules |
| `/api/v1/delivery-partners/**`, `/api/v1/deliveries/**`, `/api/v1/dispatch/**` | `logistics-service` | Bearer JWT | Partner onboarding, online/location, dispatch, OTP completion |
| `/api/v1/notifications/**`, `/api/v1/support/**`, `/api/v1/reviews/**`, `/api/v1/analytics/**`, `/api/v1/media/**`, `/api/v1/audit-logs/**` | `engagement-service` | Bearer JWT (`reviews/public/*` public) | WebSocket/Email notifications, tickets + SLA, Cloudinary, analytics |
