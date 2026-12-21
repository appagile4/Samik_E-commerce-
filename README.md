# Samik Rider (`Shopixo_Delivery_Boy_App`)

Production React Native + Expo SDK 58 delivery partner mobile application (`Samik Rider`, package `com.shopixo.delivery`) connected to the Shopixo marketplace backend.

## Key Capabilities

- **Dedicated Partner Auth**: Delivery-role-enforced login, registration, mobile/email OTP verification, forgot/reset password, `SecureStore` token storage, and single-flight refresh rotation.
- **7-Step Onboarding & Private KYC**: Personal profile + operational zone selection, 8 vehicle categories (`BICYCLE` through `FOUR_WHEELER`), private signed Cloudinary document uploads, AES-256-GCM bank details, configurable refundable Security Deposit checkout, versioned policy agreements, and live 8-stage application tracking.
- **Real-Time Duty & Dispatch**: GPS zone verification, `ON DUTY / OFF DUTY / ON BREAK` state synced with Redis + heartbeat pings, Socket.IO (`/realtime`) live order offer modal with countdown timer, pickup scan/proof, COD cash/UPI/QR collection, 6-digit OTP completion proof, and interactive live maps with multi-stop batching.
- **Returns & 2-Step Replacements**: Condition verification return pickups and strict 2-step old-item collection before replacement handover.
- **Earnings, Payouts, COD & Support**: Period earnings breakdowns, bank withdrawals with idempotency keys, COD deposit settlement uploads, refundable security deposit ledger + dispute workflow, incentive campaigns, and Delivery Support ticketing.

## Environment Configuration

Copy `.env.example` to `.env` (never commit secrets):

```env
EXPO_PUBLIC_API_URL=http://localhost:3000/api/v1
EXPO_PUBLIC_SOCKET_URL=http://localhost:3010
EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY=
EXPO_PUBLIC_GOOGLE_MAPS_IOS_KEY=
EXPO_PUBLIC_EAS_PROJECT_ID=
```

Place Firebase Android config for `com.shopixo.delivery` at `./google-services.json` before native FCM release builds (`app.config.ts` attaches it automatically when `package_name` matches `com.shopixo.delivery`).

## Build & Verification Commands

```bash
# Typecheck, lint, and Redux/utility unit tests
npm run typecheck
npm run lint
npm test

# Inspect generated native Expo config
npx expo config --type public

# Development client & EAS builds
npx eas build --platform android --profile development
npx eas build --platform ios --profile development
npx eas build --platform android --profile production
npx eas build --platform ios --profile production
```
