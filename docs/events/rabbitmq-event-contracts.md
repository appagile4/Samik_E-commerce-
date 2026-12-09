# RabbitMQ Domain Event Contracts & Outbox Pattern

## Topology
- **Exchange**: `shopixo.domain.events` (`topic`, durable)
- **Dead-Letter Exchange**: `shopixo.domain.events.dlx`
- **Retry Policy**: Up to 3 retries with `x-retry-count` header before routing to `<queue>.dlq`.
- **Idempotency**: Consumers deduplicate by `eventId` (persisted checks on critical workflows such as notifications, wallet credits, and settlements).
- **Transactional Outbox**: PostgreSQL services (`order-service`, `inventory-service`, `finance-service`) write critical events to `TransactionalOutbox` inside the same ACID database transaction as the state change.

## Registered Domain Events

- `customer.registered`, `auth.otp_requested`, `auth.security_login_alert`
- `vendor.application_submitted`, `vendor.approved`, `vendor.rejected`, `vendor.documents_required`, `vendor.suspended`
- `product.created`, `product.approved`, `product.rejected`
- `inventory.reserved`, `inventory.released`, `inventory.low_stock`
- `order.created`, `order.paid`, `order.ready_for_pickup`, `order.cancelled`
- `payment.success`, `payment.failed`, `payment.refunded`
- `delivery.assignment_requested`, `delivery.partner_assigned`, `delivery.completed`
