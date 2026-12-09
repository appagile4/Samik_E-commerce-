export const DOMAIN_EXCHANGE = 'shopixo.domain.events';

export enum DomainEventName {
  CUSTOMER_REGISTERED = 'customer.registered',
  CUSTOMER_EMAIL_VERIFIED = 'customer.email_verified',
  OTP_REQUESTED = 'auth.otp_requested',
  SMS_OTP_REQUESTED = 'auth.sms_otp_requested',
  SECURITY_LOGIN_ALERT = 'auth.security_login_alert',

  SELLER_REGISTERED = 'seller.registered',
  SELLER_EMAIL_VERIFIED = 'seller.email_verified',
  SELLER_MOBILE_VERIFIED = 'seller.mobile_verified',
  SELLER_ONBOARDING_SUBMITTED = 'seller.onboarding_submitted',
  SELLER_BANK_VERIFIED = 'seller.bank_verified',
  SELLER_DOCUMENTS_REQUESTED = 'seller.documents_requested',
  SELLER_APPROVED = 'seller.approved',
  SELLER_REJECTED = 'seller.rejected',
  SELLER_SUSPENDED = 'seller.suspended',

  VENDOR_APPLICATION_SUBMITTED = 'vendor.application_submitted',
  VENDOR_APPROVED = 'vendor.approved',
  VENDOR_REJECTED = 'vendor.rejected',
  VENDOR_DOCUMENTS_REQUIRED = 'vendor.documents_required',
  VENDOR_SUSPENDED = 'vendor.suspended',

  PRODUCT_CREATED = 'product.created',
  PRODUCT_UPDATED = 'product.updated',
  PRODUCT_APPROVED = 'product.approved',
  PRODUCT_REJECTED = 'product.rejected',

  INVENTORY_RESERVED = 'inventory.reserved',
  INVENTORY_RELEASED = 'inventory.released',
  INVENTORY_LOW_STOCK = 'inventory.low_stock',

  ORDER_CREATED = 'order.created',
  ORDER_PAID = 'order.paid',
  ORDER_ACCEPTED = 'order.accepted',
  ORDER_READY_FOR_PICKUP = 'order.ready_for_pickup',
  ORDER_CANCELLED = 'order.cancelled',

  PAYMENT_INITIATED = 'payment.initiated',
  PAYMENT_SUCCESS = 'payment.success',
  PAYMENT_FAILED = 'payment.failed',
  PAYMENT_REFUND_REQUESTED = 'payment.refund_requested',
  PAYMENT_REFUND_INITIATED = 'payment.refund.initiated',
  PAYMENT_REFUNDED = 'payment.refunded',

  RETURN_REQUESTED = 'return.requested',
  RETURN_APPROVED = 'return.approved',
  RETURN_REJECTED = 'return.rejected',
  RETURN_PICKED_UP = 'return.picked_up',
  RETURN_INSPECTED = 'return.inspected',
  REPLACEMENT_CREATED = 'replacement.created',

  VENDOR_WALLET_CREDITED = 'vendor.wallet_credited',
  VENDOR_SETTLEMENT_COMPLETED = 'vendor.settlement_completed',
  PAYOUT_REQUESTED = 'payout.requested',
  PAYOUT_COMPLETED = 'payout.completed',

  DELIVERY_PARTNER_REGISTERED = 'delivery.partner.registered',
  DELIVERY_PARTNER_APPROVED = 'delivery.partner.approved',
  DELIVERY_ASSIGNMENT_REQUESTED = 'delivery.assignment_requested',
  DELIVERY_PARTNER_ASSIGNED = 'delivery.partner_assigned',
  DELIVERY_PICKED_UP = 'delivery.picked_up',
  DELIVERY_COMPLETED = 'delivery.completed',
  DELIVERY_FAILED = 'delivery.failed',
  DELIVERY_CANCELLED = 'delivery.cancelled',
  DELIVERY_EARNING_CREATED = 'delivery.earning_created',
  DELIVERY_INCENTIVE_ACHIEVED = 'delivery.incentive_achieved',
  COD_COLLECTION_RECORDED = 'cod.collection_recorded',

  AD_CAMPAIGN_SUBMITTED = 'advertisement.campaign.submitted',
  AD_CAMPAIGN_APPROVED = 'advertisement.campaign.approved',
  AD_CAMPAIGN_REJECTED = 'advertisement.campaign.rejected',
  AD_BUDGET_LOW = 'advertisement.budget.low',
  AD_BUDGET_EXHAUSTED = 'advertisement.budget.exhausted',
  AD_BILLING_CREATED = 'advertisement.billing.created',
  POLICY_PUBLISHED = 'policy.published',

  SUPPORT_TICKET_CREATED = 'support.ticket_created',
  SUPPORT_TICKET_UPDATED = 'support.ticket_updated',
  SUPPORT_TICKET_ASSIGNED = 'support.ticket_assigned',
  SUPPORT_TICKET_ESCALATED = 'support.ticket_escalated',
  SUPPORT_TICKET_RESOLVED = 'support.ticket_resolved',
  SUPPORT_TICKET_CLOSED = 'support.ticket_closed',
  SUPPORT_TICKET_REOPENED = 'support.ticket_reopened',
  SUPPORT_SLA_WARNING = 'support.sla_warning',
  SUPPORT_SLA_BREACHED = 'support.sla_breached',
  ACCOUNT_INVITATION = 'identity.account_invitation',
  STAFF_PERMISSIONS_CHANGED = 'identity.staff_permissions_changed',
  STAFF_ACCOUNT_SUSPENDED = 'identity.staff_suspended',
  BLOG_ARTICLE_SUBMITTED = 'blog.article_submitted',
  BLOG_ARTICLE_CHANGES_REQUESTED = 'blog.article_changes_requested',
  BLOG_ARTICLE_APPROVED = 'blog.article_approved',
  BLOG_ARTICLE_REJECTED = 'blog.article_rejected',
  BLOG_ARTICLE_PUBLISHED = 'blog.article_published',
  BLOG_ARTICLE_SCHEDULED = 'blog.article_scheduled',
}

export interface DomainEventEnvelope<TPayload = Record<string, unknown>> {
  eventId: string;
  eventName: DomainEventName;
  version: number;
  occurredAt: string;
  correlationId: string;
  producer: string;
  payload: TPayload;
}

export interface OrderCreatedPayload {
  orderId: string;
  orderNumber: string;
  customerId: string;
  paymentMethod: string;
  totalAmount: string;
  currency: string;
  suborders: Array<{
    suborderId: string;
    vendorId: string;
    storeId: string;
    payableAmount: string;
  }>;
}

export interface OrderReadyForPickupPayload {
  orderId: string;
  suborderId: string;
  vendorId: string;
  storeId: string;
  pickupLat: number;
  pickupLng: number;
  dropLat: number;
  dropLng: number;
  distanceKm: number;
  codAmountToCollect: string;
}

export interface DeliveryCompletedPayload {
  deliveryId: string;
  orderId: string;
  suborderId: string;
  vendorId: string;
  deliveryPartnerId: string;
  distanceKm: number;
  completedAt: string;
  codCollectedAmount: string;
}
