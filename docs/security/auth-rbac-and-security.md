# Authentication, RBAC, Error Handling & Security Architecture

## 1. Customer & Partner Authentication Flows

### Email OTP + Password Registration
1. Client calls `POST /api/v1/auth/email/otp/request`. Backend enforces a 60-second resend cooldown, stores ONLY an HMAC-SHA256 hash with a 5-minute TTL, and emits `auth.otp_requested` to Notification Service.
2. Client calls `POST /api/v1/auth/email/otp/verify` (max 5 attempts, single-use). Existing users receive access + refresh tokens immediately; new emails receive a 15-minute `registrationToken`.
3. New customers complete `POST /api/v1/auth/email/register` with `fullName`, Nepal `phone`, and matching strong `password` + `confirmPassword`.

### Google OAuth Safe Account Linking
- `POST /api/v1/auth/google/token` verifies the token with Google and checks `email_verified === true`.
- If an existing local account shares the email, linking is ONLY allowed if the local account ALSO has `emailVerified === true`. Unverified accounts are rejected with `EMAIL_UNVERIFIED_MERGE_BLOCKED` to prevent account takeover.
- Google users are not forced to create a password, and may optionally configure one via `POST /api/v1/auth/password/setup`.

### Refresh Token Rotation & Reuse Detection
- Refresh tokens are HMAC-hashed before storage in `identity_user_sessions` alongside a `tokenFamily` ID.
- Re-presenting an already rotated/revoked refresh token immediately revokes every session in that `tokenFamily`.

## 2. RBAC & Fine-Grained Permissions

Roles supported: `SUPER_ADMIN`, `OPERATIONS_ADMIN`, `FINANCE_ADMIN`, `VENDOR_VERIFICATION_ADMIN`, `PRODUCT_MODERATION_ADMIN`, `DELIVERY_OPS_ADMIN`, `SUPPORT_MANAGER`, `SUPPORT_AGENT`, `MARKETING_ADMIN`, `VENDOR`, `DELIVERY_PARTNER`, `CUSTOMER`.

Backend guards enforce both role membership (`@Roles(...)`) and granular permissions (`@Permissions(...)` e.g. `vendors.approve`, `refunds.approve`, `payouts.approve`, `settings.update`), plus resource ownership (`assertResourceOwnership`) and strict vendor tenant isolation (`assertVendorTenantIsolation`).

## 3. Gateway-to-Service Internal Trust

`api-gateway` validates incoming JWTs and forwards `x-internal-user-context` signed via HMAC-SHA256 (`x-internal-signature` using `INTERNAL_SERVICE_SECRET`), ensuring downstream services never accept spoofed identity headers.

## 4. Standardized Error Response Contract

```json
{
  "success": false,
  "statusCode": 400,
  "message": "Validation failed",
  "errorCode": "VALIDATION_ERROR",
  "errors": [],
  "requestId": "unique-request-id",
  "timestamp": "2026-12-05T13:00:00.000Z"
}
```

Internal stack traces, SQL/Mongo internals, and secrets are stripped by `AllExceptionsFilter` and redacted in `pino` structured logs.
