import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { randomUUID } from 'crypto';
import axios from 'axios';
import { Types, type Model } from 'mongoose';
import * as nodemailer from 'nodemailer';
import { CloudinaryService } from '@app/cloudinary';
import { assertVendorTenantIsolation } from '@app/authorization';
import { Permission, RequestUserContext, UserRole } from '@app/common';
import { DomainEventName } from '@app/event-contracts';
import { PrismaService } from '@app/postgresql';
import { RabbitmqService } from '@app/rabbitmq';
import { RedisService } from '@app/redis';
import {
  AnswerQuestionDto,
  CreateQuestionDto,
  CreateReviewDto,
  CreateSupportTicketDto,
  RegisterDevicePushTokenDto,
  ReplyReviewDto,
  SignedMediaRequestDto,
  SubscribeNewsletterDto,
  TicketReplyDto,
  UnregisterDevicePushTokenDto,
} from './dto/engagement.dto';
import { PushDispatcherService } from './push-dispatcher.service';
import { RealtimeGateway } from './realtime.gateway';
import {
  NotificationAuditLog,
  NotificationAuditLogDocument,
  NotificationDeliveryRecord,
  NotificationDeliveryRecordDocument,
  NotificationPreference,
  NotificationPreferenceDocument,
} from './notifications/notification.schemas';
import {
  buildNotificationRoleFilter,
  CUSTOMER_ONLY_EVENTS,
  DELIVERY_PARTNER_ONLY_EVENTS,
  getAllowedRolesForDomainEvent,
  MANDATORY_SECURITY_CATEGORIES,
  mapEventCategoryFromName,
  preferenceGroupForCategory,
  sanitizePlainText,
  validateActionUrl,
  VENDOR_ONLY_EVENTS,
} from './notifications/notification-helpers';
import {
  DevicePushToken,
  DevicePushTokenDocument,
  NewsletterSubscription,
  NewsletterSubscriptionDocument,
  Notification,
  NotificationDocument,
  NotificationTemplate,
  NotificationTemplateDocument,
  ProductQuestion,
  ProductQuestionDocument,
  ProductReview,
  ProductReviewDocument,
  SupportTicket,
  SupportTicketDocument,
} from './schemas/engagement.schemas';

const EVENT_FRIENDLY_MESSAGES: Record<string, { title: string; body: string }> = {
  [DomainEventName.CUSTOMER_REGISTERED]: {
    title: 'Welcome to Samik Shopping!',
    body: 'Your account is active. Explore verified Nepal stores, live deals & fast ward delivery.',
  },
  [DomainEventName.CUSTOMER_EMAIL_VERIFIED]: {
    title: 'Email Verified',
    body: 'Your Shopixo email verification is complete.',
  },
  [DomainEventName.SECURITY_LOGIN_ALERT]: {
    title: 'New Sign-In Detected',
    body: 'A new login was recorded on your Shopixo account. Reset your password if this was not you.',
  },
  [DomainEventName.ORDER_CREATED]: {
    title: 'Order Placed Successfully',
    body: 'Your order has been received and is being prepared by the seller.',
  },
  [DomainEventName.ORDER_CONFIRMED]: {
    title: 'Order Confirmed',
    body: 'Your order has been confirmed and queued for fulfillment.',
  },
  [DomainEventName.ORDER_PAID]: {
    title: 'Payment Confirmed',
    body: 'Payment verified. Thank you for shopping with Samik Shopping.',
  },
  [DomainEventName.PAYMENT_SUCCESS]: {
    title: 'Payment Successful',
    body: 'Your order payment has been confirmed.',
  },
  [DomainEventName.ORDER_ACCEPTED]: {
    title: 'Order Accepted by Seller',
    body: 'The seller has accepted your order and started packing it.',
  },
  [DomainEventName.ORDER_READY_FOR_PICKUP]: {
    title: 'Order Packed & Ready for Pickup',
    body: 'Your package is packed and ready for dispatch with our delivery fleet.',
  },
  [DomainEventName.ORDER_SHIPPED]: {
    title: 'Order Shipped',
    body: 'Your package has been handed over to delivery.',
  },
  [DomainEventName.ORDER_OUT_FOR_DELIVERY]: {
    title: 'Out for Delivery',
    body: 'Our delivery partner is on the way with your parcel.',
  },
  [DomainEventName.ORDER_DELIVERED]: {
    title: 'Order Delivered Successfully',
    body: 'Your order has been delivered cleanly.',
  },
  [DomainEventName.ORDER_CANCELLED]: {
    title: 'Order Cancelled',
    body: 'Your order cancellation has been recorded cleanly.',
  },
  [DomainEventName.PAYMENT_FAILED]: {
    title: 'Payment Failed',
    body: 'Your payment attempt did not go through. Please retry payment from My Orders.',
  },
  [DomainEventName.PAYMENT_REFUND_INITIATED]: {
    title: 'Refund Initiated',
    body: 'Your refund request has been initiated back to your payment account.',
  },
  [DomainEventName.PAYMENT_REFUNDED]: {
    title: 'Refund Completed',
    body: 'Your refund has been approved and processed.',
  },
  [DomainEventName.RETURN_REQUESTED]: {
    title: 'Return Request Received',
    body: 'Return request submitted and pending review.',
  },
  [DomainEventName.RETURN_UPDATED]: {
    title: 'Return Request Updated',
    body: 'There is a status update on your return request.',
  },
  [DomainEventName.RETURN_APPROVED]: {
    title: 'Return Approved / Pickup Scheduled',
    body: 'Your return request has been approved for reverse pickup.',
  },
  [DomainEventName.RETURN_REJECTED]: {
    title: 'Return Request Rejected',
    body: 'Please inspect the return review note in your dashboard.',
  },
  [DomainEventName.RETURN_INSPECTED]: {
    title: 'Warehouse QC Inspection Complete',
    body: 'Your returned item inspection report has been recorded.',
  },
  [DomainEventName.REPLACEMENT_CREATED]: {
    title: 'Replacement / Exchange Requested',
    body: 'Your replacement or variant exchange request is active.',
  },
  [DomainEventName.REPLACEMENT_APPROVED]: {
    title: 'Replacement Request Approved',
    body: 'Your replacement item has been approved for dispatch.',
  },
  [DomainEventName.SELLER_REGISTERED]: {
    title: 'Seller Registration Submitted',
    body: 'Your seller onboarding profile was received for KYC verification.',
  },
  [DomainEventName.SELLER_ONBOARDING_SUBMITTED]: {
    title: 'New Seller Application Received',
    body: 'A seller KYC onboarding packet is awaiting verification review.',
  },
  [DomainEventName.VENDOR_APPLICATION_SUBMITTED]: {
    title: 'New Seller Store Application',
    body: 'A vendor verification application is pending admin approval.',
  },
  [DomainEventName.VENDOR_REJECTED]: {
    title: 'Storefront Application Update',
    body: 'Verification notes were posted on your store application.',
  },
  [DomainEventName.VENDOR_DOCUMENTS_REQUIRED]: {
    title: 'Additional Store Documents Required',
    body: 'Please upload the requested verification documents to continue onboarding.',
  },
  [DomainEventName.SELLER_KYC_APPROVED]: {
    title: 'Seller KYC Approved',
    body: 'Your seller verification has been approved.',
  },
  [DomainEventName.SELLER_KYC_REJECTED]: {
    title: 'Seller KYC Update',
    body: 'Please inspect the verification feedback on your KYC application.',
  },
  [DomainEventName.VENDOR_WALLET_CREDITED]: {
    title: 'Seller Wallet Credited',
    body: 'Order proceeds have been credited to your seller wallet ledger.',
  },
  [DomainEventName.SELLER_SETTLEMENT_INITIATED]: {
    title: 'Settlement Initiated',
    body: 'Your seller settlement batch is being processed.',
  },
  [DomainEventName.VENDOR_SETTLEMENT_COMPLETED]: {
    title: 'Settlement Completed',
    body: 'Your seller settlement payout has completed.',
  },
  [DomainEventName.WITHDRAWAL_APPROVED]: {
    title: 'Withdrawal Request Approved',
    body: 'Your withdrawal payout has been approved for transfer.',
  },
  [DomainEventName.WITHDRAWAL_REJECTED]: {
    title: 'Withdrawal Request Update',
    body: 'Your withdrawal request was not approved. View Finance notes for details.',
  },
  [DomainEventName.DELIVERY_PARTNER_VERIFIED]: {
    title: 'Delivery Partner Verified',
    body: 'Your identity & vehicle KYC documents have been verified.',
  },
  [DomainEventName.DELIVERY_ACCEPTED]: {
    title: 'Delivery Accepted',
    body: 'A rider accepted the pickup request and is proceeding to the store.',
  },
  [DomainEventName.DELIVERY_PICKUP_REMINDER]: {
    title: 'Pickup Reminder',
    body: 'Reminder: please proceed to pick up the assigned package.',
  },
  [DomainEventName.DELIVERY_PAYOUT_INITIATED]: {
    title: 'Delivery Payout Initiated',
    body: 'Your delivery partner payout has been initiated.',
  },
  [DomainEventName.DELIVERY_PAYOUT_COMPLETED]: {
    title: 'Delivery Payout Completed',
    body: 'Your delivery partner payout has been transferred.',
  },
  [DomainEventName.DELIVERY_PENALTY_UPDATED]: {
    title: 'Delivery Dispute / Penalty Update',
    body: 'An update was posted regarding your delivery penalty or dispute review.',
  },
  [DomainEventName.DELIVERY_ASSIGNMENT_REQUESTED]: {
    title: 'New Delivery Offer Near You',
    body: 'Tap to inspect pickup, drop distance & accept before the timer expires.',
  },
  [DomainEventName.DELIVERY_BATCH_ASSIGNED]: {
    title: 'Multi-Order Route Assigned',
    body: 'An optimized multi-stop delivery route batch has been assigned to you.',
  },
  [DomainEventName.DELIVERY_KYC_STATUS_CHANGED]: {
    title: 'Delivery KYC Application Update',
    body: 'Your onboarding KYC status has been reviewed. Open the Delivery Partner App for details.',
  },
  [DomainEventName.DELIVERY_SECURITY_DEPOSIT_DUE]: {
    title: 'Security Deposit Pending',
    body: 'Complete your refundable security deposit to activate duty availability.',
  },
  [DomainEventName.DELIVERY_SECURITY_DEPOSIT_PAID]: {
    title: 'Security Deposit Verified',
    body: 'Your security deposit has been verified. You can now switch ON DUTY.',
  },
  [DomainEventName.DELIVERY_SECURITY_DEPOSIT_FAILED]: {
    title: 'Security Deposit Payment Failed',
    body: 'Your security deposit transaction could not be verified. Please retry.',
  },
  [DomainEventName.DELIVERY_SECURITY_DEPOSIT_REFUND_REQUESTED]: {
    title: 'Security Deposit Refund Initiated',
    body: 'Your refundable security deposit clearance request has been created.',
  },
  [DomainEventName.DELIVERY_SECURITY_DEPOSIT_REFUND_PROCESSING]: {
    title: 'Security Deposit Refund Processing',
    body: 'Your security deposit refund is being processed through the payment gateway.',
  },
  [DomainEventName.DELIVERY_SECURITY_DEPOSIT_REFUNDED]: {
    title: 'Security Deposit Refund Completed',
    body: 'Your security deposit refund has been completed.',
  },
  [DomainEventName.DELIVERY_SECURITY_DEPOSIT_REFUND_FAILED]: {
    title: 'Security Deposit Refund Failed',
    body: 'Your security deposit refund attempt could not be completed and is flagged for review.',
  },
  [DomainEventName.DELIVERY_SECURITY_DEPOSIT_DISPUTED]: {
    title: 'Security Deposit Dispute Logged',
    body: 'Your security deposit deduction dispute has been recorded for review.',
  },
  [DomainEventName.DELIVERY_WITHDRAWAL_REQUESTED]: {
    title: 'Withdrawal Request Submitted',
    body: 'Your delivery earnings withdrawal request is queued for payout review.',
  },
  [DomainEventName.DELIVERY_WITHDRAWAL_REJECTED]: {
    title: 'Withdrawal Request Returned',
    body: 'Your withdrawal request was not approved and funds have been returned to your wallet.',
  },
  [DomainEventName.STAFF_TASK_ASSIGNED]: {
    title: 'New Staff Task Assigned',
    body: 'A new operational task has been assigned to you.',
  },
  [DomainEventName.STAFF_WORK_ASSIGNMENT_UPDATED]: {
    title: 'Work Assignment Updated',
    body: 'Your operational work assignment was updated.',
  },
  [DomainEventName.SYSTEM_ALERT]: {
    title: 'Important System Alert',
    body: 'An operational system alert requires your attention.',
  },
  [DomainEventName.BLOG_ARTICLE_ASSIGNED]: {
    title: 'New Article Assigned',
    body: 'An editorial article has been assigned to you.',
  },
  [DomainEventName.PRODUCT_APPROVED]: {
    title: 'Product Approved & Live',
    body: 'Your product listing has passed Admin review and is now visible to shoppers.',
  },
  [DomainEventName.PRODUCT_REJECTED]: {
    title: 'Product Needs Revision',
    body: 'Admin flagged your product listing for guidelines mismatch. Check moderation notes.',
  },
  [DomainEventName.INVENTORY_LOW_STOCK]: {
    title: 'Low Inventory Alert',
    body: 'One of your product variants is running low on stock. Restock soon.',
  },
  [DomainEventName.SELLER_APPROVED]: {
    title: 'Seller Account Approved',
    body: 'Congratulations! Your seller store KYC is approved for live marketplace selling.',
  },
  [DomainEventName.SELLER_REJECTED]: {
    title: 'Seller KYC Application Update',
    body: 'Please review the onboarding feedback submitted by Samik Verification Admin.',
  },
  [DomainEventName.SELLER_DOCUMENTS_REQUESTED]: {
    title: 'Additional KYC Document Requested',
    body: 'Verification Admin requested updated KYC documents for your seller account.',
  },
  [DomainEventName.VENDOR_APPROVED]: {
    title: 'Storefront Live on Samik',
    body: 'Your store profile is active and ready to publish products.',
  },
  [DomainEventName.DELIVERY_PARTNER_REGISTERED]: {
    title: 'Delivery Partner Application Submitted',
    body: 'Your delivery partner KYC application is under admin verification.',
  },
  [DomainEventName.DELIVERY_PARTNER_APPROVED]: {
    title: 'Delivery Partner Account Approved',
    body: 'Welcome aboard! Your Delivery Partner Hub is now active.',
  },
  [DomainEventName.DELIVERY_PARTNER_ASSIGNED]: {
    title: 'Delivery Partner Assigned',
    body: 'A delivery rider has been assigned to deliver your order.',
  },
  [DomainEventName.DELIVERY_PICKED_UP]: {
    title: 'Order Out for Delivery',
    body: 'Your package has been picked up and is on the way to your address.',
  },
  [DomainEventName.DELIVERY_COMPLETED]: {
    title: 'Confirm Product Received',
    body: 'Your delivery partner has handed over your order. Please confirm that you have safely received your package.',
  },
  [DomainEventName.DELIVERY_PICKUP_READY]: {
    title: 'Order Ready for Pickup',
    body: 'Seller has packed and marked the order Ready for Pickup. Proceed to pickup location.',
  },
  [DomainEventName.ORDER_PACKING_ESTIMATE_UPDATED]: {
    title: 'Preparation Time Updated',
    body: 'The seller updated estimated preparation time for your order.',
  },
  [DomainEventName.DELIVERY_HANDOVER_CONFIRMED]: {
    title: 'Customer Confirmed — Package Safely Received.',
    body: 'The customer confirmed safe receipt of their delivered order.',
  },
  [DomainEventName.DELIVERY_HANDOVER_ISSUE_REPORTED]: {
    title: 'Handover Issue Reported',
    body: 'A delivery handover issue was reported and queued for customer support resolution.',
  },
  [DomainEventName.ORDER_NO_PARTNER_CANCELLED]: {
    title: 'Order Cancelled — No Delivery Partner Available',
    body: 'No delivery partner accepted within 15 minutes. Stock has been released and prepaid refunds initiated automatically.',
  },
  [DomainEventName.DELIVERY_FAILED]: {
    title: 'Delivery Attempt Update',
    body: 'A delivery attempt could not be completed. Check live tracking or support.',
  },
  [DomainEventName.DELIVERY_EARNING_CREATED]: {
    title: 'Delivery Earning Credited',
    body: 'Delivery earnings have been credited to your wallet.',
  },
  [DomainEventName.DELIVERY_INCENTIVE_ACHIEVED]: {
    title: 'Incentive Milestone Unlocked',
    body: 'Congratulations! You earned an incentive bonus payout.',
  },
  [DomainEventName.AD_CAMPAIGN_SUBMITTED]: {
    title: 'Ad Campaign Submitted',
    body: 'Your sponsored campaign was submitted for editorial approval.',
  },
  [DomainEventName.AD_CAMPAIGN_APPROVED]: {
    title: 'Ad Campaign Live',
    body: 'Your advertisement campaign has been approved and is live.',
  },
  [DomainEventName.AD_CAMPAIGN_REJECTED]: {
    title: 'Ad Campaign Update',
    body: 'Your advertisement campaign requires review adjustments.',
  },
  [DomainEventName.AD_BUDGET_LOW]: {
    title: 'Low Advertisement Budget',
    body: 'Your ad account balance is running low. Top up to avoid pausing.',
  },
  [DomainEventName.POLICY_PUBLISHED]: {
    title: 'Updated Platform Terms & Policy Published',
    body: 'A new policy version is live. Please review and confirm consent.',
  },
  [DomainEventName.PAYOUT_COMPLETED]: {
    title: 'Payout Transferred',
    body: 'Your settlement payout has been released to your verified bank account.',
  },
  [DomainEventName.SUPPORT_TICKET_CREATED]: {
    title: 'Support Ticket Created',
    body: 'We received your support request. Our department support team will respond shortly.',
  },
  [DomainEventName.SUPPORT_TICKET_UPDATED]: {
    title: 'New Support Ticket Reply',
    body: 'There is a new update on your support ticket.',
  },
  [DomainEventName.SUPPORT_TICKET_ASSIGNED]: {
    title: 'Support Ticket Assigned',
    body: 'A support ticket has been assigned to you in your department queue.',
  },
  [DomainEventName.SUPPORT_TICKET_ESCALATED]: {
    title: 'Support Ticket Escalated',
    body: 'A support ticket has been escalated for urgent priority handling.',
  },
  [DomainEventName.SUPPORT_TICKET_RESOLVED]: {
    title: 'Support Ticket Resolved',
    body: 'Your support ticket has been marked as resolved. Rate your experience or reopen if needed.',
  },
  [DomainEventName.SUPPORT_TICKET_CLOSED]: {
    title: 'Support Ticket Closed',
    body: 'Your support ticket has been closed.',
  },
  [DomainEventName.SUPPORT_TICKET_REOPENED]: {
    title: 'Support Ticket Reopened',
    body: 'A resolved support ticket has been reopened for follow-up.',
  },
  [DomainEventName.SUPPORT_SLA_WARNING]: {
    title: 'Support SLA Deadline Approaching',
    body: 'An active support ticket is nearing its configured SLA target.',
  },
  [DomainEventName.SUPPORT_SLA_BREACHED]: {
    title: 'Support SLA Breached',
    body: 'A support ticket exceeded its configured SLA deadline and requires immediate attention.',
  },
  [DomainEventName.STAFF_PERMISSIONS_CHANGED]: {
    title: 'Account Permissions Updated',
    body: 'Your support department or permission scope has been updated by Super Admin.',
  },
  [DomainEventName.STAFF_ACCOUNT_SUSPENDED]: {
    title: 'Support Account Status Notice',
    body: 'Your support staff account status has changed.',
  },
  [DomainEventName.BLOG_ARTICLE_SUBMITTED]: {
    title: 'Article Submitted for Review',
    body: 'A blog article has been submitted to the editorial review queue.',
  },
  [DomainEventName.BLOG_ARTICLE_CHANGES_REQUESTED]: {
    title: 'Editorial Revisions Requested',
    body: 'An editor requested changes on your blog article. Check feedback to revise & resubmit.',
  },
  [DomainEventName.BLOG_ARTICLE_APPROVED]: {
    title: 'Article Approved for Publishing',
    body: 'Your blog article passed editorial review and is approved.',
  },
  [DomainEventName.BLOG_ARTICLE_REJECTED]: {
    title: 'Article Submission Rejected',
    body: 'An editor rejected your blog submission. Review the reason inside your workspace.',
  },
  [DomainEventName.BLOG_ARTICLE_PUBLISHED]: {
    title: 'Article Published Live',
    body: 'Your article is now live on the public Shopixo Blog!',
  },
  [DomainEventName.BLOG_ARTICLE_SCHEDULED]: {
    title: 'Article Scheduled',
    body: 'Your approved blog article is scheduled for automatic publication.',
  },
};

@Injectable()
export class EngagementService implements OnModuleInit {
  private readonly logger = new Logger(EngagementService.name);
  private mailTransporter: nodemailer.Transporter | null = null;

  constructor(
    @InjectModel(Notification.name)
    private readonly notificationModel: Model<NotificationDocument>,
    @InjectModel(SupportTicket.name)
    private readonly ticketModel: Model<SupportTicketDocument>,
    @InjectModel(ProductReview.name)
    private readonly reviewModel: Model<ProductReviewDocument>,
    @InjectModel(ProductQuestion.name)
    private readonly questionModel: Model<ProductQuestionDocument>,
    private readonly prisma: PrismaService,
    private readonly rabbitmq: RabbitmqService,
    private readonly cloudinary: CloudinaryService,
    private readonly configService: ConfigService,
    private readonly realtime: RealtimeGateway,
    @Optional()
    @InjectModel(NotificationTemplate.name)
    private readonly templateModel?: Model<NotificationTemplateDocument>,
    @Optional()
    @InjectModel(DevicePushToken.name)
    private readonly pushTokenModel?: Model<DevicePushTokenDocument>,
    @Optional()
    private readonly pushDispatcher?: PushDispatcherService,
    @Optional()
    private readonly redis?: RedisService,
    @Optional()
    @InjectModel(NotificationPreference.name)
    private readonly preferenceModel?: Model<NotificationPreferenceDocument>,
    @Optional()
    @InjectModel(NotificationDeliveryRecord.name)
    private readonly deliveryRecordModel?: Model<NotificationDeliveryRecordDocument>,
    @Optional()
    @InjectModel(NotificationAuditLog.name)
    private readonly auditLogModel?: Model<NotificationAuditLogDocument>,
    @Optional()
    @InjectModel(NewsletterSubscription.name)
    private readonly newsletterModel?: Model<NewsletterSubscriptionDocument>,
  ) {
    const smtpHost = this.configService.get<string>('SMTP_HOST', '').trim();
    if (smtpHost && smtpHost !== 'smtp.example.com') {
      const smtpPort = Number(this.configService.get<string | number>('SMTP_PORT', 587));
      const rawSecure = this.configService.get<string | boolean>('SMTP_SECURE', false);
      const secure = rawSecure === true || String(rawSecure).toLowerCase() === 'true';
      const smtpUser = this.configService.get<string>('SMTP_USER', '').trim();
      const smtpPass = this.configService.get<string>('SMTP_PASS', '').replace(/\s+/g, '');
      this.mailTransporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure,
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
      });
    }
  }

  async onModuleInit() {
    if (process.env.SKIP_INFRA_CONNECT === 'true') return;
    if (this.mailTransporter) {
      this.mailTransporter
        .verify()
        .then(() => {
          this.logger.log('Nodemailer SMTP transporter verified and ready');
        })
        .catch((err) => {
          this.logger.warn(`Nodemailer SMTP verification failed: ${(err as Error).message}`);
        });
    }
    // Upgrade legacy single-field unique index to compound { eventId, userId } cleanly
    await this.notificationModel.collection.dropIndex('eventId_1').catch(() => undefined);
    await this.notificationModel.syncIndexes().catch(() => undefined);
    await this.reviewModel.collection
      .dropIndex('productId_1_customerId_1_orderId_1')
      .catch(() => undefined);
    await this.reviewModel.syncIndexes().catch(() => undefined);

    await this.rabbitmq
      .subscribe(
        'engagement.notifications',
        [
          DomainEventName.CUSTOMER_REGISTERED,
          DomainEventName.CUSTOMER_EMAIL_VERIFIED,
          DomainEventName.SECURITY_LOGIN_ALERT,
          DomainEventName.OTP_REQUESTED,
          DomainEventName.SMS_OTP_REQUESTED,
          DomainEventName.ORDER_CREATED,
          DomainEventName.ORDER_CONFIRMED,
          DomainEventName.ORDER_PAID,
          DomainEventName.PAYMENT_SUCCESS,
          DomainEventName.ORDER_ACCEPTED,
          DomainEventName.ORDER_READY_FOR_PICKUP,
          DomainEventName.ORDER_SHIPPED,
          DomainEventName.ORDER_OUT_FOR_DELIVERY,
          DomainEventName.ORDER_DELIVERED,
          DomainEventName.ORDER_CANCELLED,
          DomainEventName.PAYMENT_FAILED,
          DomainEventName.PAYMENT_REFUND_INITIATED,
          DomainEventName.PAYMENT_REFUNDED,
          DomainEventName.RETURN_REQUESTED,
          DomainEventName.RETURN_UPDATED,
          DomainEventName.RETURN_APPROVED,
          DomainEventName.RETURN_REJECTED,
          DomainEventName.RETURN_INSPECTED,
          DomainEventName.REPLACEMENT_CREATED,
          DomainEventName.REPLACEMENT_APPROVED,
          DomainEventName.PRODUCT_APPROVED,
          DomainEventName.PRODUCT_REJECTED,
          DomainEventName.INVENTORY_LOW_STOCK,
          DomainEventName.SELLER_REGISTERED,
          DomainEventName.SELLER_ONBOARDING_SUBMITTED,
          DomainEventName.VENDOR_APPLICATION_SUBMITTED,
          DomainEventName.VENDOR_APPROVED,
          DomainEventName.VENDOR_REJECTED,
          DomainEventName.VENDOR_DOCUMENTS_REQUIRED,
          DomainEventName.SELLER_KYC_APPROVED,
          DomainEventName.SELLER_KYC_REJECTED,
          DomainEventName.SELLER_APPROVED,
          DomainEventName.SELLER_REJECTED,
          DomainEventName.SELLER_DOCUMENTS_REQUESTED,
          DomainEventName.VENDOR_WALLET_CREDITED,
          DomainEventName.SELLER_SETTLEMENT_INITIATED,
          DomainEventName.VENDOR_SETTLEMENT_COMPLETED,
          DomainEventName.WITHDRAWAL_APPROVED,
          DomainEventName.WITHDRAWAL_REJECTED,
          DomainEventName.DELIVERY_PARTNER_REGISTERED,
          DomainEventName.DELIVERY_PARTNER_VERIFIED,
          DomainEventName.DELIVERY_PARTNER_APPROVED,
          DomainEventName.DELIVERY_ASSIGNMENT_REQUESTED,
          DomainEventName.DELIVERY_OFFER_EXPIRED,
          DomainEventName.DELIVERY_DUTY_CHANGED,
          DomainEventName.DELIVERY_LOCATION_UPDATED,
          DomainEventName.DELIVERY_BATCH_ASSIGNED,
          DomainEventName.DELIVERY_KYC_STATUS_CHANGED,
          DomainEventName.DELIVERY_SECURITY_DEPOSIT_DUE,
          DomainEventName.DELIVERY_SECURITY_DEPOSIT_PAID,
          DomainEventName.DELIVERY_SECURITY_DEPOSIT_FAILED,
          DomainEventName.DELIVERY_SECURITY_DEPOSIT_REFUND_REQUESTED,
          DomainEventName.DELIVERY_SECURITY_DEPOSIT_REFUND_PROCESSING,
          DomainEventName.DELIVERY_SECURITY_DEPOSIT_REFUNDED,
          DomainEventName.DELIVERY_SECURITY_DEPOSIT_REFUND_FAILED,
          DomainEventName.DELIVERY_SECURITY_DEPOSIT_DISPUTED,
          DomainEventName.DELIVERY_WITHDRAWAL_REQUESTED,
          DomainEventName.DELIVERY_WITHDRAWAL_REJECTED,
          DomainEventName.DELIVERY_PARTNER_ASSIGNED,
          DomainEventName.DELIVERY_ACCEPTED,
          DomainEventName.DELIVERY_PICKUP_REMINDER,
          DomainEventName.DELIVERY_PICKED_UP,
          DomainEventName.DELIVERY_COMPLETED,
          DomainEventName.DELIVERY_FAILED,
          DomainEventName.DELIVERY_EARNING_CREATED,
          DomainEventName.DELIVERY_INCENTIVE_ACHIEVED,
          DomainEventName.DELIVERY_PAYOUT_INITIATED,
          DomainEventName.DELIVERY_PAYOUT_COMPLETED,
          DomainEventName.DELIVERY_PENALTY_UPDATED,
          DomainEventName.ORDER_PACKING_ESTIMATE_UPDATED,
          DomainEventName.DELIVERY_PICKUP_READY,
          DomainEventName.DELIVERY_HANDOVER_CONFIRMED,
          DomainEventName.DELIVERY_HANDOVER_ISSUE_REPORTED,
          DomainEventName.ORDER_NO_PARTNER_CANCELLED,
          DomainEventName.AD_CAMPAIGN_SUBMITTED,
          DomainEventName.AD_CAMPAIGN_APPROVED,
          DomainEventName.AD_CAMPAIGN_REJECTED,
          DomainEventName.AD_BUDGET_LOW,
          DomainEventName.POLICY_PUBLISHED,
          DomainEventName.PAYOUT_COMPLETED,
          DomainEventName.SUPPORT_TICKET_CREATED,
          DomainEventName.SUPPORT_TICKET_UPDATED,
          DomainEventName.SUPPORT_TICKET_ASSIGNED,
          DomainEventName.SUPPORT_TICKET_ESCALATED,
          DomainEventName.SUPPORT_TICKET_RESOLVED,
          DomainEventName.SUPPORT_TICKET_CLOSED,
          DomainEventName.SUPPORT_TICKET_REOPENED,
          DomainEventName.SUPPORT_SLA_WARNING,
          DomainEventName.SUPPORT_SLA_BREACHED,
          DomainEventName.STAFF_PERMISSIONS_CHANGED,
          DomainEventName.STAFF_ACCOUNT_SUSPENDED,
          DomainEventName.STAFF_TASK_ASSIGNED,
          DomainEventName.STAFF_WORK_ASSIGNMENT_UPDATED,
          DomainEventName.SYSTEM_ALERT,
          DomainEventName.ACCOUNT_INVITATION,
          DomainEventName.BLOG_ARTICLE_SUBMITTED,
          DomainEventName.BLOG_ARTICLE_CHANGES_REQUESTED,
          DomainEventName.BLOG_ARTICLE_APPROVED,
          DomainEventName.BLOG_ARTICLE_REJECTED,
          DomainEventName.BLOG_ARTICLE_PUBLISHED,
          DomainEventName.BLOG_ARTICLE_SCHEDULED,
          DomainEventName.BLOG_ARTICLE_ASSIGNED,
          DomainEventName.USER_LOGGED_OUT,
        ],
        async (event) => {
          await this.processNotificationEvent(event.eventId, event.eventName, event.payload);
        },
        async () => false,
      )
      .catch((err) =>
        this.logger.warn(`Notification subscriber deferred: ${(err as Error).message}`),
      );
  }

  private async resolveVendorOwnerUserId(vendorId: string): Promise<string | null> {
    if (!vendorId) return null;
    try {
      const idQuery = Types.ObjectId.isValid(vendorId)
        ? {
            $or: [
              { _id: new Types.ObjectId(vendorId) },
              { _id: vendorId as unknown as Types.ObjectId },
            ],
          }
        : { _id: vendorId as unknown as Types.ObjectId };

      const vendor = await this.notificationModel.db
        .collection('vendors')
        .findOne(idQuery, { projection: { ownerUserId: 1 } });
      if (vendor?.ownerUserId) return String(vendor.ownerUserId);

      const sellerAcc = await this.notificationModel.db
        .collection('seller_accounts')
        .findOne(
          { $or: [idQuery, { vendorId }] },
          { projection: { ownerUserId: 1, userId: 1 } },
        );
      if (sellerAcc?.ownerUserId) return String(sellerAcc.ownerUserId);
      if (sellerAcc?.userId) return String(sellerAcc.userId);

      const ownerUser = await this.notificationModel.db
        .collection('identity_users')
        .findOne({ vendorId }, { projection: { _id: 1 } });
      return ownerUser?._id ? String(ownerUser._id) : null;
    } catch {
      return null;
    }
  }

  private async resolvePartnerUserId(partnerId: string): Promise<string | null> {
    if (!partnerId) return null;
    try {
      const col = this.notificationModel.db.collection('logistics_delivery_partners');
      const orClauses: Record<string, unknown>[] = [
        { _id: partnerId as unknown as Types.ObjectId },
        { userId: partnerId },
      ];
      if (Types.ObjectId.isValid(partnerId)) {
        orClauses.unshift({ _id: new Types.ObjectId(partnerId) });
      }
      const partner = await col.findOne(
        { $or: orClauses },
        { projection: { userId: 1, ownerUserId: 1 } },
      );
      return partner?.userId
        ? String(partner.userId)
        : partner?.ownerUserId
          ? String(partner.ownerUserId)
          : null;
    } catch {
      return null;
    }
  }

  private async resolveScopedRecipients(
    eventName: DomainEventName,
    payload: Record<string, unknown>,
  ): Promise<Array<{ userId: string; role: string | null }>> {
    const recipients = new Set<string>();
    const addIfPresent = (val: unknown) => {
      if (typeof val === 'string' && val.trim()) recipients.add(val.trim());
    };

    const isPartnerOnly = DELIVERY_PARTNER_ONLY_EVENTS.has(eventName);
    const isCustomerOnly = CUSTOMER_ONLY_EVENTS.has(eventName);
    const isVendorOnly = VENDOR_ONLY_EVENTS.has(eventName);
    const allowedRoles = getAllowedRolesForDomainEvent(eventName);

    if (isPartnerOnly) {
      addIfPresent(payload.userId);
      addIfPresent(payload.recipientUserId);
      const partnerRaw =
        typeof payload.offeredPartnerId === 'string'
          ? payload.offeredPartnerId.trim()
          : typeof payload.deliveryPartnerId === 'string'
            ? payload.deliveryPartnerId.trim()
            : typeof payload.partnerId === 'string'
              ? payload.partnerId.trim()
              : '';
      if (partnerRaw) {
        const partnerUserId = await this.resolvePartnerUserId(partnerRaw);
        if (partnerUserId) recipients.add(partnerUserId);
      }
    } else if (isCustomerOnly) {
      addIfPresent(payload.customerId);
      addIfPresent(payload.recipientUserId);

      const orderId = typeof payload.orderId === 'string' ? payload.orderId.trim() : '';
      const suborderId = typeof payload.suborderId === 'string' ? payload.suborderId.trim() : '';
      const returnRequestId =
        typeof payload.returnRequestId === 'string' ? payload.returnRequestId.trim() : '';

      const isRealPrisma =
        typeof (this.prisma as unknown as { $connect?: unknown })?.$connect === 'function';
      const isUuid = (v: string) =>
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);
      const canLookupId = (v: string) => !isRealPrisma || isUuid(v);

      if (orderId) {
        if (canLookupId(orderId)) {
          const order = await this.prisma.order
            .findUnique({ where: { id: orderId }, select: { customerId: true } })
            .catch(() => null);
          if (order?.customerId) recipients.add(order.customerId);
        }
      } else if (returnRequestId) {
        if (canLookupId(returnRequestId)) {
          const ret = await this.prisma.returnRequest
            .findUnique({ where: { id: returnRequestId }, select: { customerId: true } })
            .catch(() => null);
          if (ret?.customerId) recipients.add(ret.customerId);
        }
      } else if (suborderId) {
        if (canLookupId(suborderId)) {
          const sub = await this.prisma.vendorSuborder
            .findUnique({ where: { id: suborderId }, select: { order: { select: { customerId: true } } } })
            .catch(() => null);
          if (sub?.order?.customerId) recipients.add(sub.order.customerId);
        }
      } else {
        addIfPresent(payload.userId);
      }
    } else if (isVendorOnly) {
      addIfPresent(payload.ownerUserId);
      addIfPresent(payload.recipientUserId);
      addIfPresent(payload.userId);
      const vendorIds = new Set<string>();
      if (typeof payload.vendorId === 'string' && payload.vendorId.trim()) {
        vendorIds.add(payload.vendorId.trim());
      }
      const orderId = typeof payload.orderId === 'string' ? payload.orderId.trim() : '';
      const suborderId = typeof payload.suborderId === 'string' ? payload.suborderId.trim() : '';
      if (orderId) {
        const order = await this.prisma.order
          .findUnique({
            where: { id: orderId },
            include: { suborders: { select: { vendorId: true } } },
          })
          .catch(() => null);
        for (const s of order?.suborders || []) {
          if (s.vendorId) vendorIds.add(s.vendorId);
        }
      } else if (suborderId) {
        const sub = await this.prisma.vendorSuborder
          .findUnique({ where: { id: suborderId }, select: { vendorId: true } })
          .catch(() => null);
        if (sub?.vendorId) vendorIds.add(sub.vendorId);
      }
      for (const vId of vendorIds) {
        const ownerId = await this.resolveVendorOwnerUserId(vId);
        if (ownerId) recipients.add(ownerId);
      }

      const partnerRaw =
        typeof payload.deliveryPartnerId === 'string'
          ? payload.deliveryPartnerId.trim()
          : typeof payload.partnerId === 'string'
            ? payload.partnerId.trim()
            : '';
      if (partnerRaw && allowedRoles && allowedRoles.includes(UserRole.DELIVERY_PARTNER)) {
        const partnerUserId = await this.resolvePartnerUserId(partnerRaw);
        if (partnerUserId) recipients.add(partnerUserId);
      }
    } else {
      addIfPresent(payload.userId);
      addIfPresent(payload.recipientUserId);
      addIfPresent(payload.customerId);
      addIfPresent(payload.ownerUserId);
      addIfPresent(payload.assigneeId);
      addIfPresent(payload.authorId);
      addIfPresent(payload.editorId);

      if (
        payload.notifyStaffAdmins === true ||
        [
          DomainEventName.SELLER_ONBOARDING_SUBMITTED,
          DomainEventName.VENDOR_APPLICATION_SUBMITTED,
          DomainEventName.SUPPORT_TICKET_ESCALATED,
          DomainEventName.ORDER_NO_PARTNER_CANCELLED,
          DomainEventName.DELIVERY_HANDOVER_ISSUE_REPORTED,
        ].includes(eventName)
      ) {
        try {
          const staffAdmins = await this.notificationModel.db
            .collection('identity_users')
            .find(
              {
                role: {
                  $in: [
                    UserRole.STAFF_ADMIN,
                    UserRole.OPERATIONS_ADMIN,
                    UserRole.VENDOR_VERIFICATION_ADMIN,
                    UserRole.SUPPORT_MANAGER,
                  ],
                },
                isActive: { $ne: false },
                isSuspended: { $ne: true },
              },
              { projection: { _id: 1 } },
            )
            .limit(20)
            .toArray();
          for (const sa of staffAdmins) {
            if (sa?._id) recipients.add(String(sa._id));
          }
        } catch {
          // optional staff admin routing
        }
      }

      if (payload.notifySuperAdmin === true) {
        try {
          const superAdmins = await this.notificationModel.db
            .collection('identity_users')
            .find({ role: UserRole.SUPER_ADMIN, isActive: { $ne: false } }, { projection: { _id: 1 } })
            .limit(10)
            .toArray();
          for (const sa of superAdmins) {
            if (sa?._id) recipients.add(String(sa._id));
          }
        } catch {
          // optional superadmin lookup
        }
      }

      const vendorIds = new Set<string>();
      if (typeof payload.vendorId === 'string' && payload.vendorId.trim()) {
        vendorIds.add(payload.vendorId.trim());
      }

      const orderId = typeof payload.orderId === 'string' ? payload.orderId.trim() : '';
      const suborderId = typeof payload.suborderId === 'string' ? payload.suborderId.trim() : '';
      const returnRequestId =
        typeof payload.returnRequestId === 'string' ? payload.returnRequestId.trim() : '';

      if (orderId) {
        const order = await this.prisma.order
          .findUnique({
            where: { id: orderId },
            include: { suborders: { select: { vendorId: true } } },
          })
          .catch(() => null);
        if (order?.customerId) recipients.add(order.customerId);
        if (
          order?.suborders &&
          [
            DomainEventName.ORDER_CREATED,
            DomainEventName.ORDER_PAID,
            DomainEventName.ORDER_CANCELLED,
          ].includes(eventName)
        ) {
          for (const s of order.suborders) {
            if (s.vendorId) vendorIds.add(s.vendorId);
          }
        }
      } else if (returnRequestId) {
        const ret = await this.prisma.returnRequest
          .findUnique({
            where: { id: returnRequestId },
            select: { customerId: true, suborder: { select: { vendorId: true } } },
          })
          .catch(() => null);
        if (ret?.customerId) recipients.add(ret.customerId);
        if (ret?.suborder?.vendorId) vendorIds.add(ret.suborder.vendorId);
      } else if (suborderId) {
        const sub = await this.prisma.vendorSuborder
          .findUnique({
            where: { id: suborderId },
            select: { vendorId: true, order: { select: { customerId: true } } },
          })
          .catch(() => null);
        if (sub?.order?.customerId) recipients.add(sub.order.customerId);
        if (sub?.vendorId) vendorIds.add(sub.vendorId);
      }

      for (const vId of vendorIds) {
        const ownerId = await this.resolveVendorOwnerUserId(vId);
        if (ownerId) recipients.add(ownerId);
      }

      const partnerRaw =
        typeof payload.deliveryPartnerId === 'string'
          ? payload.deliveryPartnerId.trim()
          : typeof payload.partnerId === 'string'
            ? payload.partnerId.trim()
            : '';
      if (partnerRaw && allowedRoles && allowedRoles.includes(UserRole.DELIVERY_PARTNER)) {
        const partnerUserId = await this.resolvePartnerUserId(partnerRaw);
        if (partnerUserId) recipients.add(partnerUserId);
      }
    }

    const candidateIds = Array.from(recipients);
    if (candidateIds.length === 0) return [];

    const roleMap = new Map<string, string>();
    const hasIdentityDb = Boolean(this.notificationModel?.db?.collection);
    if (hasIdentityDb) {
      try {
        const validObjIds = candidateIds
          .filter((id) => Types.ObjectId.isValid(id))
          .map((id) => new Types.ObjectId(id));
        if (validObjIds.length > 0) {
          const users = await this.notificationModel.db
            .collection('identity_users')
            .find({ _id: { $in: validObjIds } }, { projection: { _id: 1, role: 1 } })
            .toArray();
          for (const u of users) {
            if (u?._id && typeof u.role === 'string') {
              roleMap.set(String(u._id), u.role.toUpperCase());
            }
          }
        }
      } catch {
        // Fallback when identity_users lookup is unavailable in unit tests
      }
    }

    const resolved: Array<{ userId: string; role: string | null }> = [];
    for (const userId of candidateIds) {
      const actualRole = roleMap.get(userId) ?? null;
      if (allowedRoles) {
        if (actualRole && !allowedRoles.includes(actualRole as UserRole)) {
          continue;
        }
        resolved.push({ userId, role: actualRole || allowedRoles[0] });
      } else {
        resolved.push({ userId, role: actualRole });
      }
    }
    return resolved;
  }

  private async resolveRecipientUserIds(
    eventName: DomainEventName,
    payload: Record<string, unknown>,
  ): Promise<string[]> {
    const resolved = await this.resolveScopedRecipients(eventName, payload);
    return resolved.map((r) => r.userId);
  }

  private async sendOtpEmail(
    email: string,
    otp: string,
    purpose?: string,
    throwOnFailure = false,
  ): Promise<void> {
    if (!this.mailTransporter) {
      this.logger.warn('Email SMTP service is not configured. Check SMTP_HOST/SMTP_USER/SMTP_PASS.');
      if (throwOnFailure) {
        throw new ServiceUnavailableException(
          'Unable to send the verification email right now. Please try again in a few minutes.',
        );
      }
      return;
    }

    const from = this.configService.get<string>(
      'SMTP_FROM',
      'Samik Shopping <no-reply@shopixo.com.np>',
    );
    const subject =
      purpose === 'PASSWORD_RESET'
        ? 'Reset Your Samik Shopping Password'
        : purpose === 'SELLER_EMAIL_VERIFY'
          ? 'Verify Your Samik Seller Email'
          : 'Your Samik Shopping Verification Code';
    const html = `
      <div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;padding:24px;border:1px solid #e2e8f0;border-radius:12px;background:#ffffff;">
        <h2 style="margin:0 0 8px;color:#0B235B;font-size:20px;">Samik Shopping Verification</h2>
        <p style="margin:0 0 18px;color:#475569;font-size:14px;">Use the 6-digit verification code below. It expires in 5 minutes.</p>
        <div style="padding:16px;text-align:center;background:#F1F5F9;border-radius:10px;letter-spacing:6px;font-size:28px;font-weight:800;color:#0049C9;">${otp}</div>
        <p style="margin:18px 0 0;color:#64748B;font-size:12px;">If you did not request this code, please ignore this email and never share your OTP with anyone.</p>
      </div>
    `;

    try {
      await this.mailTransporter.sendMail({
        from,
        to: email,
        subject,
        text: `Your Samik Shopping verification OTP is ${otp}. It expires in 5 minutes. Never share this code with anyone.`,
        html,
      });
      this.logger.log(`OTP verification email sent to ${email}`);
    } catch (err) {
      const errMsg = (err as Error).message;
      this.logger.warn(`Email OTP delivery failed (${errMsg})`);
      if (throwOnFailure) {
        throw new ServiceUnavailableException(
          'Unable to send the verification email right now. Please try again in a few minutes.',
        );
      }
    }
  }

  async processNotificationEvent(
    eventId: string,
    eventName: DomainEventName,
    rawPayload: Record<string, unknown>,
    strictEmailDelivery = false,
  ) {
    // The delivery code may only reach the customer: it proves the rider handed the parcel over
    const { deliveryOtp, ...payload } = rawPayload;
    if (eventName === DomainEventName.OTP_REQUESTED) {
      const email = String(payload.email || '').trim();
      const otp = String(payload.otp || '').trim();
      const purpose = typeof payload.purpose === 'string' ? payload.purpose : undefined;
      await this.sendOtpEmail(email, otp, purpose, strictEmailDelivery);
      return;
    }

    if (eventName === DomainEventName.SMS_OTP_REQUESTED) {
      await this.dispatchSmsOtp(
        String(payload.phone || ''),
        String(payload.otp || ''),
        typeof payload.message === 'string' ? payload.message : undefined,
      );
      return;
    }

    if (eventName === DomainEventName.DELIVERY_LOCATION_UPDATED) {
      this.realtime.emitToDeliveryOpsAdmins('admin:delivery:partner:location', payload);
      if (typeof payload.customerId === 'string' && payload.customerId) {
        this.realtime.emitToUser(payload.customerId, 'delivery.partner.location', payload);
      }
      if (typeof payload.vendorId === 'string' && payload.vendorId) {
        this.realtime.emitToVendor(payload.vendorId, 'delivery.partner.location', payload);
      }
      return;
    }

    if (eventName === DomainEventName.DELIVERY_PARTNER_ASSIGNED) {
      const targetPartnerId = String(payload.deliveryPartnerId || payload.partnerId || '');
      if (targetPartnerId) {
        this.realtime.emitToPartner(targetPartnerId, 'delivery.assignment.confirmed', payload);
      }
      if (typeof payload.vendorId === 'string' && payload.vendorId) {
        this.realtime.emitToVendor(payload.vendorId, 'delivery.assignment.confirmed', payload);
      }
      this.realtime.emitToDeliveryOpsAdmins('admin:delivery:job:assigned', payload);
    }

    if (eventName === DomainEventName.DELIVERY_PICKUP_READY) {
      const targetPartnerId = String(payload.deliveryPartnerId || payload.partnerId || '');
      if (targetPartnerId) {
        this.realtime.emitToPartner(targetPartnerId, 'delivery.pickup.ready', payload);
      }
    }

    if (eventName === DomainEventName.ORDER_PACKING_ESTIMATE_UPDATED) {
      const targetPartnerId = String(payload.deliveryPartnerId || payload.partnerId || '');
      if (targetPartnerId) {
        this.realtime.emitToPartner(targetPartnerId, 'delivery.packing.updated', payload);
      }
      if (typeof payload.vendorId === 'string' && payload.vendorId) {
        this.realtime.emitToVendor(payload.vendorId, 'delivery.packing.updated', payload);
      }
      if (typeof payload.customerId === 'string' && payload.customerId) {
        this.realtime.emitToUser(payload.customerId, 'delivery.packing.updated', payload);
      }
    }

    if (eventName === DomainEventName.DELIVERY_HANDOVER_CONFIRMED) {
      const targetPartnerId = String(payload.deliveryPartnerId || payload.partnerId || '');
      if (targetPartnerId) {
        this.realtime.emitToPartner(targetPartnerId, 'delivery.handover.confirmed', payload);
      }
      if (typeof payload.vendorId === 'string' && payload.vendorId) {
        this.realtime.emitToVendor(payload.vendorId, 'delivery.handover.confirmed', payload);
      }
      this.realtime.emitToDeliveryOpsAdmins('admin:delivery:handover:confirmed', payload);
    }

    if (eventName === DomainEventName.DELIVERY_HANDOVER_ISSUE_REPORTED) {
      const targetPartnerId = String(payload.deliveryPartnerId || payload.partnerId || '');
      if (targetPartnerId) {
        this.realtime.emitToPartner(targetPartnerId, 'delivery.handover.issue', payload);
      }
      if (typeof payload.vendorId === 'string' && payload.vendorId) {
        this.realtime.emitToVendor(payload.vendorId, 'delivery.handover.issue', payload);
      }
      this.realtime.emitToDeliveryOpsAdmins('admin:delivery:handover:issue', payload);
    }

    if (eventName === DomainEventName.ORDER_NO_PARTNER_CANCELLED) {
      const offeredPartnerId = String(payload.offeredPartnerId || '');
      if (offeredPartnerId) {
        this.realtime.emitToPartner(offeredPartnerId, 'delivery.assignment.cancelled', payload);
      }
      if (typeof payload.vendorId === 'string' && payload.vendorId) {
        this.realtime.emitToVendor(payload.vendorId, 'delivery.assignment.cancelled', payload);
      }
      this.realtime.emitToDeliveryOpsAdmins('admin:delivery:assignment:timeout', payload);
    }

    if (eventName === DomainEventName.DELIVERY_DUTY_CHANGED) {
      this.realtime.emitToDeliveryOpsAdmins('admin:delivery:partner:duty', payload);
      if (typeof payload.partnerId === 'string' && payload.partnerId) {
        this.realtime.emitToPartner(payload.partnerId, 'delivery:duty:changed', payload);
      }
      return;
    }

    if (eventName === DomainEventName.DELIVERY_ASSIGNMENT_REQUESTED) {
      const targetPartnerId = String(payload.offeredPartnerId || '');
      if (targetPartnerId) {
        this.realtime.emitToPartner(targetPartnerId, 'delivery:order:offer', payload);
      }
      this.realtime.emitToDeliveryOpsAdmins('admin:delivery:job:offered', payload);
    }

    if (eventName === DomainEventName.DELIVERY_OFFER_EXPIRED) {
      const expiredPartnerId = String(payload.expiredPartnerId || '');
      if (expiredPartnerId) {
        this.realtime.emitToPartner(expiredPartnerId, 'delivery:order:offer_expired', payload);
      }
      return;
    }

    if (eventName === DomainEventName.DELIVERY_BATCH_ASSIGNED) {
      const targetPartnerId = String(payload.partnerId || '');
      if (targetPartnerId) {
        this.realtime.emitToPartner(targetPartnerId, 'delivery:batch:assigned', payload);
      }
      this.realtime.emitToDeliveryOpsAdmins('admin:delivery:batch:assigned', payload);
    }

    if (
      eventName === DomainEventName.ORDER_OUT_FOR_DELIVERY ||
      eventName === DomainEventName.DELIVERY_PICKED_UP
    ) {
      const targetPartnerId = String(payload.deliveryPartnerId || payload.partnerId || '');
      if (targetPartnerId) {
        this.realtime.emitToPartner(targetPartnerId, 'delivery:pickup:verified', payload);
      }
      this.realtime.emitToDeliveryOpsAdmins('admin:delivery:job:picked_up', payload);
    }

    if (eventName === DomainEventName.USER_LOGGED_OUT) {
      const targetUserId = typeof payload.userId === 'string' ? payload.userId.trim() : '';
      const sessionId = typeof payload.sessionId === 'string' ? payload.sessionId.trim() : '';
      const deviceId = typeof payload.deviceId === 'string' ? payload.deviceId.trim() : '';
      if (targetUserId) {
        if (payload.allSessions === true) {
          await this.realtime.disconnectUserSockets?.(targetUserId, 'LOGOUT_ALL_SESSIONS');
        } else {
          await this.realtime.disconnectSessionSockets?.(targetUserId, sessionId || null, 'LOGOUT');
        }
        if (this.pushTokenModel && (payload.allSessions === true || deviceId)) {
          const tokenFilter: Record<string, unknown> = { userId: targetUserId, isActive: true };
          if (deviceId && payload.allSessions !== true) {
            tokenFilter.deviceId = deviceId;
          }
          await this.pushTokenModel
            .updateMany(tokenFilter, {
              $set: {
                isActive: false,
                tokenStatus: 'LOGGED_OUT',
                deviceStatus: 'LOGGED_OUT',
                deactivatedAt: new Date(),
                deactivationReason:
                  payload.allSessions === true ? 'LOGOUT_ALL_SESSIONS' : 'USER_LOGOUT',
              },
            })
            .catch(() => undefined);
        }
      }
      return;
    }

    if (eventName === DomainEventName.STAFF_ACCOUNT_SUSPENDED) {
      const targetUserId = typeof payload.userId === 'string' ? payload.userId.trim() : '';
      if (targetUserId) {
        await this.realtime.disconnectUserSockets?.(targetUserId, 'ACCOUNT_SUSPENDED');
        if (this.pushTokenModel) {
          await this.pushTokenModel
            .updateMany(
              { userId: targetUserId, isActive: true },
              {
                $set: {
                  isActive: false,
                  tokenStatus: 'INVALID',
                  deviceStatus: 'SUSPENDED',
                  deactivatedAt: new Date(),
                  deactivationReason: 'ACCOUNT_SUSPENDED',
                },
              },
            )
            .catch(() => undefined);
        }
      }
    }

    const recipients = await this.resolveScopedRecipients(eventName, payload);

    if (eventName === DomainEventName.ACCOUNT_INVITATION) {
      await this.sendAccountInvitationEmail(payload);
      return;
    }

    if (recipients.length === 0) return;

    const customTemplate = this.templateModel
      ? await this.templateModel.findOne({ eventKey: eventName, isActive: true }).lean()
      : null;
    const defaultMsg = EVENT_FRIENDLY_MESSAGES[eventName] ?? {
      title: `Marketplace Update: ${eventName}`,
      body: `Event ${eventName} has been processed.`,
    };
    const orderNumSuffix =
      typeof payload.orderNumber === 'string' && payload.orderNumber
        ? ` (${payload.orderNumber})`
        : '';
    const modProductName =
      typeof payload.productName === 'string' && payload.productName.trim()
        ? sanitizePlainText(payload.productName)
        : '';
    const modProductSku =
      typeof payload.sku === 'string' && payload.sku.trim()
        ? sanitizePlainText(payload.sku)
        : '';
    const modReason =
      typeof payload.reason === 'string' && payload.reason.trim()
        ? sanitizePlainText(payload.reason)
        : '';
    const modStatus =
      typeof payload.status === 'string' ? payload.status.trim().toUpperCase() : '';

    let dynamicTitle = `${defaultMsg.title}${orderNumSuffix}`;
    let dynamicBody = defaultMsg.body;
    let description: string | null = null;

    if (eventName === DomainEventName.PRODUCT_REJECTED) {
      const isSuspended = modStatus === 'SUSPENDED';
      const actionVerb = isSuspended ? 'suspended' : 'rejected';
      const productLabel = modProductName
        ? `"${modProductName}"${modProductSku ? ` (SKU: ${modProductSku})` : ''}`
        : 'Your product listing';
      dynamicTitle = isSuspended
        ? modProductName
          ? `Product Suspended: ${modProductName}`
          : 'Product Listing Suspended'
        : modProductName
          ? `Product Rejected: ${modProductName}`
          : 'Product Rejected';
      dynamicBody = modReason
        ? `${productLabel} was ${actionVerb} by admin. Reason: ${modReason}`
        : `${productLabel} was ${actionVerb} during admin review. Open Seller Products to view details.`;
      if (modReason) {
        description = `Rejection Reason: ${modReason}\nPlease update the product listing and save your changes to resubmit for moderation.`;
      }
    } else if (eventName === DomainEventName.PRODUCT_APPROVED && modProductName) {
      dynamicTitle = `Product Approved: ${modProductName}`;
      dynamicBody = `Your product "${modProductName}"${modProductSku ? ` (SKU: ${modProductSku})` : ''} passed admin review and is now live on Samik Shopping.`;
    } else if (eventName === DomainEventName.DELIVERY_KYC_STATUS_CHANGED) {
      const catLabel =
        typeof payload.rejectionCategoryLabel === 'string' && payload.rejectionCategoryLabel.trim()
          ? sanitizePlainText(payload.rejectionCategoryLabel)
          : '';
      if (modStatus === 'REJECTED') {
        dynamicTitle = 'Delivery Application Rejected';
        dynamicBody = modReason
          ? `Your delivery rider application has been rejected${catLabel ? ` (${catLabel})` : ''}. Reason: ${modReason}`
          : 'Your delivery rider application has been rejected. Open the Delivery Partner App to review details and any security deposit refund status.';
        if (modReason) {
          description = `${catLabel ? `Category: ${catLabel}\n` : ''}Reason: ${modReason}`;
        }
      } else if (modStatus === 'APPROVED' || modStatus === 'ACTIVE') {
        dynamicTitle = 'Delivery Application Approved';
        dynamicBody =
          'Your delivery partner application was approved. Complete any required security deposit to start receiving orders.';
      }
    } else if (eventName === DomainEventName.DELIVERY_SECURITY_DEPOSIT_REFUND_REQUESTED) {
      const amt = Number(payload.requestedAmount || 0);
      const refundCode = typeof payload.refundCode === 'string' ? payload.refundCode : '';
      const refundStatus = typeof payload.status === 'string' ? payload.status : 'REFUND_PENDING';
      if (refundStatus === 'NOT_ELIGIBLE') {
        dynamicTitle = 'Security Deposit Refund Blocked';
        dynamicBody = `Deposit refund verification${refundCode ? ` (${refundCode})` : ''} found unresolved COD or delivery liabilities against${amt > 0 ? ` NPR ${amt.toFixed(2)}` : ' your deposit'}.`;
      } else {
        dynamicTitle =
          refundStatus === 'MANUAL_REFUND_REQUIRED'
            ? 'Security Deposit Refund Queued (Manual Review)'
            : 'Security Deposit Refund Request Created';
        dynamicBody = `Your security deposit refund request${refundCode ? ` (${refundCode})` : ''} for NPR ${amt.toFixed(2)} has been created${refundStatus === 'MANUAL_REFUND_REQUIRED' ? ' for verified bank/wallet transfer' : ''}.`;
      }
    } else if (eventName === DomainEventName.DELIVERY_SECURITY_DEPOSIT_REFUND_PROCESSING) {
      const amt = Number(payload.requestedAmount || 0);
      const refundCode = typeof payload.refundCode === 'string' ? payload.refundCode : '';
      const gw =
        typeof payload.gateway === 'string' && payload.gateway.trim()
          ? sanitizePlainText(payload.gateway)
          : 'payment gateway';
      dynamicTitle = 'Security Deposit Refund Processing';
      dynamicBody = `Your security deposit refund${refundCode ? ` (${refundCode})` : ''} of NPR ${amt.toFixed(2)} is now processing via ${gw}.`;
    } else if (eventName === DomainEventName.DELIVERY_SECURITY_DEPOSIT_REFUNDED) {
      const amt = Number(payload.approvedAmount || payload.requestedAmount || 0);
      const ref =
        typeof payload.refundReference === 'string' && payload.refundReference.trim()
          ? sanitizePlainText(payload.refundReference)
          : '';
      const refundCode = typeof payload.refundCode === 'string' ? payload.refundCode : '';
      dynamicTitle = 'Security Deposit Refund Completed';
      dynamicBody = `Your security deposit refund${refundCode ? ` (${refundCode})` : ''} of NPR ${amt.toFixed(2)} has been completed${ref ? ` (Ref: ${ref})` : ''}.`;
    } else if (eventName === DomainEventName.DELIVERY_SECURITY_DEPOSIT_REFUND_FAILED) {
      const amt = Number(payload.requestedAmount || 0);
      const refundCode = typeof payload.refundCode === 'string' ? payload.refundCode : '';
      const failReason =
        typeof payload.failureReason === 'string' && payload.failureReason.trim()
          ? sanitizePlainText(payload.failureReason)
          : '';
      dynamicTitle = 'Security Deposit Refund Failed';
      dynamicBody = `Your security deposit refund${refundCode ? ` (${refundCode})` : ''} for NPR ${amt.toFixed(2)} failed${failReason ? `: ${failReason}` : ''}. Finance review is queued for retry or manual transfer.`;
    }

    const title = customTemplate?.titleTemplate || dynamicTitle;
    let body = customTemplate?.bodyTemplate || dynamicBody;
    if (
      customTemplate?.bodyTemplate &&
      eventName === DomainEventName.PRODUCT_REJECTED &&
      modReason &&
      !customTemplate.bodyTemplate.includes(modReason)
    ) {
      body = `${customTemplate.bodyTemplate} Reason: ${modReason}`;
    }
    const category = mapEventCategoryFromName(
      eventName,
      typeof payload.category === 'string' ? payload.category : null,
    );

    const resolveRelatedEntity = (): { type: string | null; id: string | null } => {
      if (typeof payload.deliveryId === 'string' && payload.deliveryId) {
        return { type: 'DELIVERY', id: payload.deliveryId };
      }
      if (typeof payload.returnRequestId === 'string' && payload.returnRequestId) {
        return { type: 'RETURN', id: payload.returnRequestId };
      }
      if (typeof payload.suborderId === 'string' && payload.suborderId) {
        return { type: 'SUBORDER', id: payload.suborderId };
      }
      if (typeof payload.orderId === 'string' && payload.orderId) {
        return { type: 'ORDER', id: payload.orderId };
      }
      if (typeof payload.productId === 'string' && payload.productId) {
        return { type: 'PRODUCT', id: payload.productId };
      }
      if (typeof payload.ticketId === 'string' && payload.ticketId) {
        return { type: 'SUPPORT_TICKET', id: payload.ticketId };
      }
      if (typeof payload.articleId === 'string' && payload.articleId) {
        return { type: 'BLOG_ARTICLE', id: payload.articleId };
      }
      return { type: 'SYSTEM', id: eventId };
    };
    const relatedEntity = resolveRelatedEntity();

    const computeRoleSafeDeepLink = (recipientRole: string | null): { actionUrl: string | null; targetApp: string } => {
      const upperRole = String(recipientRole || '').toUpperCase();
      let candidateUrl: string | null =
        typeof payload.actionUrl === 'string' && payload.actionUrl.trim()
          ? payload.actionUrl.trim()
          : null;

      if (!candidateUrl) {
        if (upperRole === UserRole.DELIVERY_PARTNER) {
          if (eventName === DomainEventName.DELIVERY_KYC_STATUS_CHANGED) {
            candidateUrl = '/onboarding/application-status';
          } else if (eventName.includes('security_deposit') || eventName.includes('deposit')) {
            candidateUrl = '/wallet/security-deposit';
          } else if (typeof payload.deliveryId === 'string' && payload.deliveryId) {
            candidateUrl = `/orders/${payload.deliveryId}`;
          } else if (typeof payload.ticketId === 'string' && payload.ticketId) {
            candidateUrl = `/support/${payload.ticketId}`;
          } else if (eventName.includes('payout') || eventName.includes('earning')) {
            candidateUrl = '/wallet';
          } else {
            candidateUrl = '/notifications';
          }
        } else if (upperRole === UserRole.VENDOR) {
          if (typeof payload.suborderId === 'string' && payload.suborderId) {
            candidateUrl = `/seller/orders/${payload.suborderId}`;
          } else if (typeof payload.orderId === 'string' && payload.orderId) {
            candidateUrl = '/seller/orders';
          } else if (typeof payload.productId === 'string' && payload.productId) {
            candidateUrl = `/seller/products/edit/${payload.productId}`;
          } else {
            candidateUrl = '/seller/notifications';
          }
        } else if (payload.ticketId) {
          candidateUrl = `/support/${String(payload.ticketId)}`;
        } else if (payload.returnRequestId) {
          candidateUrl = `/returns/${String(payload.returnRequestId)}`;
        } else if (payload.orderId) {
          candidateUrl = `/orders/${String(payload.orderId)}`;
        } else if (payload.slug) {
          candidateUrl = `/blog/${String(payload.slug)}`;
        }
      }

      let safeUrl: string | null = null;
      try {
        safeUrl = validateActionUrl(candidateUrl);
      } catch {
        safeUrl = null;
      }

      const targetApp =
        upperRole === UserRole.DELIVERY_PARTNER
          ? 'SAMIK_RIDER'
          : upperRole === UserRole.CUSTOMER
            ? 'SAMIK_CUSTOMER'
            : upperRole === UserRole.VENDOR
              ? 'SELLER_PANEL'
              : upperRole === UserRole.BLOGGER
                ? 'BLOGGER_PANEL'
                : 'ADMIN_PANEL';

      return { actionUrl: safeUrl, targetApp };
    };

    for (const recipient of recipients) {
      const { userId, role } = recipient;
      const { actionUrl, targetApp } = computeRoleSafeDeepLink(role);
      const recipientBody =
        eventName === DomainEventName.ORDER_OUT_FOR_DELIVERY &&
        role === UserRole.CUSTOMER &&
        typeof deliveryOtp === 'string' &&
        deliveryOtp
          ? `${body} Your delivery code is ${deliveryOtp}. Give it to the rider only when you receive your parcel.`
          : body;
      const baseMetadata = { ...payload, eventName, category, actionUrl, deepLink: actionUrl, targetApp };
      const enrichedMetadata = role ? { ...baseMetadata, targetRole: role } : baseMetadata;
      let allowedPushScopes: Array<'PUSH' | 'WEB_PUSH'> = ['PUSH', 'WEB_PUSH'];
      if (this.preferenceModel && !MANDATORY_SECURITY_CATEGORIES.has(category)) {
        const pref = await this.preferenceModel.findOne({ userId }).lean().catch(() => null);
        const prefGroup = preferenceGroupForCategory(category);
        if (pref && pref.categoryPreferences?.[prefGroup] === false) {
          continue;
        }
        if (pref?.channelPreferences) {
          allowedPushScopes = allowedPushScopes.filter(
            (scope) => pref.channelPreferences?.[scope] !== false,
          );
        }
      }

      const alreadyExists = await this.notificationModel.exists({ eventId, userId });
      if (alreadyExists) continue;

      const notif = await this.notificationModel.findOneAndUpdate(
        { eventId, userId },
        {
          $setOnInsert: {
            userId,
            recipientRole: role,
            notificationType: eventName,
            relatedEntityType: relatedEntity.type,
            relatedEntityId: relatedEntity.id,
            targetApp,
            deepLink: actionUrl,
            eventId,
            title,
            body: recipientBody,
            description,
            category,
            priority: typeof payload.priority === 'string' ? payload.priority : 'NORMAL',
            actionUrl,
            channel: 'IN_APP',
            metadata: enrichedMetadata,
          },
        },
        { upsert: true, new: true },
      );

      if (this.redis?.client.status === 'ready') {
        await this.redis.client
          .del(
            `notifications:unread:${userId}`,
            `notifications:unread:v2:ANY:${userId}`,
            `notifications:unread:v2:${role || 'ANY'}:${userId}`,
          )
          .catch(() => undefined);
      }

      this.realtime.emitToUser(userId, 'notification', notif);

      const now = new Date();
      if (this.deliveryRecordModel) {
        await this.deliveryRecordModel
          .updateOne(
            { idempotencyKey: `event:${eventId}:${userId}:IN_APP` },
            {
              $setOnInsert: {
                campaignId: `event:${eventId}`,
                recipientUserId: userId,
                recipientRole: role || UserRole.CUSTOMER,
                channel: 'IN_APP',
                provider: 'IN_APP_SOCKET',
                providerMessageId: String(notif._id),
                status: 'DELIVERED',
                attemptCount: 1,
                lastAttemptAt: now,
                deliveredAt: now,
                notificationId: String(notif._id),
                idempotencyKey: `event:${eventId}:${userId}:IN_APP`,
                metadata: { eventName, targetApp },
              },
            },
            { upsert: true },
          )
          .catch(() => undefined);
      }

      if (this.auditLogModel) {
        await this.auditLogModel
          .create({
            actorId: typeof payload.actorId === 'string' ? payload.actorId : 'SYSTEM',
            actorRole: 'SYSTEM',
            action: 'SYSTEM_EVENT_NOTIFICATION_DISPATCHED',
            campaignId: `event:${eventId}`,
            targetId: userId,
            metadata: {
              eventName,
              recipientRole: role,
              targetApp,
              category,
              notificationId: String(notif._id),
            },
          })
          .catch(() => undefined);
      }

      if (allowedPushScopes.length > 0 && this.pushDispatcher) {
        const pushRes = await this.pushDispatcher
          .sendToUser(
            userId,
            {
              notificationId: String(notif._id),
              eventId,
              title,
              body: recipientBody,
              recipientRole: role,
              data: enrichedMetadata,
            },
            allowedPushScopes,
          )
          .catch((err) => {
            this.logger.warn(`Push dispatch error for ${userId}: ${(err as Error).message}`);
            return null;
          });

        if (this.deliveryRecordModel && pushRes && pushRes.attempted > 0) {
          const pushStatus = pushRes.delivered > 0 ? 'PROVIDER_ACCEPTED' : 'FAILED';
          await this.deliveryRecordModel
            .updateOne(
              { idempotencyKey: `event:${eventId}:${userId}:PUSH` },
              {
                $setOnInsert: {
                  campaignId: `event:${eventId}`,
                  recipientUserId: userId,
                  recipientRole: role || UserRole.CUSTOMER,
                  channel: pushRes.channels.some((c) => c.includes('WEB')) ? 'WEB_PUSH' : 'PUSH',
                  provider: pushRes.channels.join('+') || 'EXPO',
                  providerMessageId: pushRes.expoTicketId,
                  expoTicketId: pushRes.expoTicketId,
                  status: pushStatus,
                  attemptCount: 1,
                  lastAttemptAt: now,
                  nextRetryAt: pushStatus === 'FAILED' ? new Date(now.getTime() + 60_000) : null,
                  notificationId: String(notif._id),
                  idempotencyKey: `event:${eventId}:${userId}:PUSH`,
                  metadata: { eventName, targetApp },
                },
              },
              { upsert: true },
            )
            .catch(() => undefined);
        }
      }
    }
  }

  private async sendAccountInvitationEmail(payload: Record<string, unknown>): Promise<void> {
    const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : '';
    const fullName = typeof payload.fullName === 'string' ? payload.fullName : 'Team Member';
    const activationUrl = typeof payload.activationUrl === 'string' ? payload.activationUrl : '';
    const loginUrl = typeof payload.loginUrl === 'string' ? payload.loginUrl : '';
    const accountType = typeof payload.accountType === 'string' ? payload.accountType : 'STAFF';
    const roleLabel =
      accountType === 'BLOGGER'
        ? `Blogger (${String(payload.bloggerRole || 'BLOGGER')})`
        : `Support Staff (${String(payload.supportDepartment || 'SUPPORT')} - ${String(payload.supportRole || 'AGENT')})`;
    const refId =
      typeof payload.employeeId === 'string'
        ? `Employee ID: ${payload.employeeId}`
        : typeof payload.bloggerId === 'string'
          ? `Blogger ID: ${payload.bloggerId}`
          : '';

    if (!email || !activationUrl || !this.mailTransporter) {
      this.logger.log(
        `Invitation prepared for ${email} (${roleLabel}); SMTP transporter inactive or incomplete payload.`,
      );
      return;
    }

    const from =
      this.configService.get<string>('SMTP_FROM') ||
      `Samik Shopping <${this.configService.get<string>('SMTP_USER', 'no-reply@shopixo.com.np')}>`;

    try {
      await this.mailTransporter.sendMail({
        from,
        to: email,
        subject: `Activate Your Shopixo ${roleLabel} Account`,
        text: `Hello ${fullName},\n\nYour Shopixo ${roleLabel} account has been created (${refId}).\n\nActivate and set your password within 48 hours:\n${activationUrl}\n\nAfter activation, sign in at: ${loginUrl}\n`,
        html: `
          <div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:28px;border:1px solid #e2e8f0;border-radius:16px;background:#ffffff;color:#0f172a">
            <div style="display:inline-block;padding:6px 12px;border-radius:999px;background:#eff6ff;color:#1d4ed8;font-size:12px;font-weight:700;letter-spacing:0.05em">SHOPIXO TEAM PORTAL</div>
            <h2 style="margin:16px 0 8px;font-size:22px;color:#0f172a">Welcome, ${fullName}</h2>
            <p style="margin:0 0 12px;color:#475569;line-height:1.6">
              Super Admin has provisioned your <strong>${roleLabel}</strong> account.${refId ? `<br/><strong>${refId}</strong>` : ''}
            </p>
            <p style="margin:0 0 20px;color:#475569;line-height:1.6">
              Click the button below to set your password and activate your portal access. This link expires in 48 hours.
            </p>
            <a href="${activationUrl}" style="display:inline-block;padding:12px 24px;background:#1d4ed8;color:#ffffff;text-decoration:none;border-radius:10px;font-weight:700">Activate Account & Set Password</a>
            <p style="margin:20px 0 0;font-size:12px;color:#64748b;word-break:break-all">
              Or paste this link: ${activationUrl}<br/>Portal login: ${loginUrl}
            </p>
          </div>
        `,
      });
    } catch (err) {
      this.logger.warn(`Failed sending invitation email to ${email}: ${(err as Error).message}`);
    }
  }

  async listNotificationTemplates() {
    if (!this.templateModel) return [];
    return this.templateModel.find().sort({ eventKey: 1 }).lean();
  }

  async upsertNotificationTemplate(body: {
    eventKey: string;
    titleTemplate: string;
    bodyTemplate: string;
    channels?: string[];
    isActive?: boolean;
  }) {
    if (!this.templateModel) throw new BadRequestException('Template model unavailable');
    return this.templateModel.findOneAndUpdate(
      { eventKey: body.eventKey },
      {
        $set: {
          titleTemplate: body.titleTemplate.trim(),
          bodyTemplate: body.bodyTemplate.trim(),
          channels: body.channels ?? ['IN_APP', 'EMAIL'],
          isActive: body.isActive ?? true,
        },
      },
      { upsert: true, new: true },
    );
  }

  private async dispatchSmsOtp(phone: string, otp: string, customMessage?: string): Promise<void> {
    const token = this.configService.get<string>('SMS_API_TOKEN', '');
    const apiUrl = this.configService.get<string>(
      'SMS_API_URL',
      'https://api.sparrowsms.com/v2/sms/',
    );
    const sender = this.configService.get<string>('SMS_SENDER_IDENTITY', 'ShopixoNP');

    if (!token || token.startsWith('example_') || token.startsWith('your_')) {
      this.logger.log(
        `SMS provider placeholder active; skipped outbound SMS dispatch for ${phone.slice(0, 5)}****`,
      );
      return;
    }

    try {
      await axios.post(
        apiUrl,
        {
          token,
          from: sender,
          to: phone,
          text: customMessage?.trim() || `Shopixo verification OTP: ${otp}. Valid for 5 minutes.`,
        },
        { timeout: 5000 },
      );
    } catch (err) {
      this.logger.warn(`SMS OTP delivery failed: ${(err as Error).message}`);
    }
  }

  getPushCapabilities() {
    return (
      this.pushDispatcher?.getCapabilitySummary() ?? {
        fcmConfigured: false,
        apnsKeyLoaded: false,
        apnsDirectReady: false,
        expoPushReady: true,
        webPushReady: false,
        vapidPublicKey: null,
      }
    );
  }

  private async enforcePushEndpointRateLimit(userId: string, bucket: 'register', max = 25) {
    if (!userId || this.redis?.client.status !== 'ready') return;
    const key = `ratelimit:push-${bucket}:${userId}`;
    try {
      const count = await this.redis.client.incr(key);
      if (count === 1) {
        await this.redis.client.expire(key, 60);
      }
      if (count > max) {
        throw new HttpException(
          {
            message: 'Too many notification requests. Please wait a minute and retry.',
            errorCode: 'RATE_LIMIT_EXCEEDED',
          },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }
    } catch (err) {
      if (err instanceof HttpException) throw err;
    }
  }

  private inferPushTokenType(dto: RegisterDevicePushTokenDto): 'EXPO' | 'FCM' | 'APNS' | 'WEB_PUSH' {
    if (dto.tokenType) return dto.tokenType;
    if (dto.subscription) return 'WEB_PUSH';
    if (dto.platform === 'web') return 'FCM';
    if (dto.token.startsWith('ExponentPushToken[') || dto.token.startsWith('ExpoPushToken[')) {
      return 'EXPO';
    }
    if (dto.platform === 'ios' && /^[a-f0-9]{64,}$/i.test(dto.token.trim())) {
      return 'APNS';
    }
    return 'FCM';
  }

  async registerDevicePushToken(
    userId: string,
    dto: RegisterDevicePushTokenDto,
    verifiedRole?: string | null,
  ) {
    if (!this.pushTokenModel) {
      throw new BadRequestException('Push token repository unavailable');
    }
    await this.enforcePushEndpointRateLimit(userId, 'register', 25);
    const token = dto.token.trim();
    const tokenType = this.inferPushTokenType(dto);
    const now = new Date();
    const normalizedRole = verifiedRole ? verifiedRole.trim().toUpperCase() : null;
    const normalizedAppName =
      dto.appName?.trim() ||
      (normalizedRole === UserRole.DELIVERY_PARTNER
        ? 'Samik_Rider'
        : dto.platform === 'web'
          ? 'Shopixo_Web'
          : 'Samik_App');

    if (dto.deviceId?.trim()) {
      // Prevent account-switch cross-user leaks: deactivate previous users on the same physical device/app
      await this.pushTokenModel.updateMany(
        {
          userId: { $ne: userId },
          deviceId: dto.deviceId.trim(),
          platform: dto.platform,
          appName: { $in: [normalizedAppName, null] },
          isActive: true,
        },
        {
          $set: {
            isActive: false,
            tokenStatus: 'LOGGED_OUT',
            deviceStatus: 'REVOKED',
            deactivatedAt: now,
            deactivationReason: 'ACCOUNT_SWITCHED_ON_DEVICE',
          },
        },
      );

      await this.pushTokenModel.updateMany(
        {
          userId,
          deviceId: dto.deviceId.trim(),
          platform: dto.platform,
          token: { $ne: token },
        },
        {
          $set: {
            isActive: false,
            tokenStatus: 'EXPIRED',
            deviceStatus: 'REVOKED',
            deactivatedAt: now,
            deactivationReason: 'REPLACED_BY_NEW_DEVICE_TOKEN',
          },
        },
      );
    }

    const doc = await this.pushTokenModel.findOneAndUpdate(
      { token },
      {
        $set: {
          userId,
          role: normalizedRole,
          appName: normalizedAppName,
          token,
          tokenType,
          platform: dto.platform,
          deviceId: dto.deviceId?.trim() || null,
          deviceStatus: 'ACTIVE',
          appVersion: dto.appVersion?.trim() || null,
          browserName: dto.browserName?.trim() || null,
          osName: dto.osName?.trim() || null,
          deviceName: dto.deviceName?.trim() || null,
          userAgent: dto.userAgent?.trim() || null,
          subscription: dto.subscription || null,
          isActive: true,
          tokenStatus: 'ACTIVE',
          deactivatedAt: null,
          deactivationReason: null,
          lastError: null,
          lastSeenAt: now,
        },
      },
      { upsert: true, new: true },
    );

    return {
      registered: true,
      id: String(doc._id),
      role: doc.role ?? null,
      appName: doc.appName ?? null,
      tokenType: doc.tokenType,
      platform: doc.platform,
      browserName: doc.browserName ?? null,
      osName: doc.osName ?? null,
      deviceName: doc.deviceName ?? null,
    };
  }

  async unregisterDevicePushToken(userId: string, dto: UnregisterDevicePushTokenDto) {
    if (!this.pushTokenModel) return { unregistered: 0 };
    const filter: Record<string, unknown> = { userId };
    if (dto.token?.trim() && dto.deviceId?.trim()) {
      filter.$or = [{ token: dto.token.trim() }, { deviceId: dto.deviceId.trim() }];
    } else if (dto.token?.trim()) {
      filter.token = dto.token.trim();
    } else if (dto.deviceId?.trim()) {
      filter.deviceId = dto.deviceId.trim();
    }
    const res = await this.pushTokenModel.updateMany(filter, {
      $set: {
        isActive: false,
        tokenStatus: 'LOGGED_OUT',
        deviceStatus: 'LOGGED_OUT',
        deactivatedAt: new Date(),
        deactivationReason: 'USER_LOGOUT',
      },
    });
    return { unregistered: res.modifiedCount };
  }

  async listMyNotifications(userId: string, userRole?: string) {
    const roleFilter = buildNotificationRoleFilter(userRole);
    const query = Object.keys(roleFilter).length > 0 ? { userId, ...roleFilter } : { userId };
    return this.notificationModel.find(query).sort({ createdAt: -1 }).limit(50).lean();
  }

  async markNotificationRead(userId: string, notificationId: string) {
    const updated = await this.notificationModel
      .findOneAndUpdate({ _id: notificationId, userId }, { $set: { isRead: true } }, { new: true })
      .lean();
    if (!updated) throw new NotFoundException('Notification not found');
    return updated;
  }

  async markAllNotificationsRead(userId: string) {
    const result = await this.notificationModel.updateMany(
      { userId, isRead: false },
      { $set: { isRead: true } },
    );
    return { updatedCount: result.modifiedCount };
  }

  async listMyTickets(userId: string) {
    return this.ticketModel
      .find({ requesterId: userId })
      .select('-internalNotes')
      .sort({ createdAt: -1 })
      .limit(100)
      .lean();
  }

  async createTicket(user: RequestUserContext, dto: CreateSupportTicketDto) {
    const subject = String(dto.subject || '').trim();
    const description = String(dto.description || '').trim();
    const category = String(dto.category || 'GENERAL').trim().toUpperCase();
    if (subject.length < 4) {
      throw new BadRequestException('Subject must be at least 4 characters long.');
    }
    if (description.length < 5) {
      throw new BadRequestException('Description must be at least 5 characters long.');
    }

    const requesterType =
      user.role === UserRole.VENDOR
        ? 'VENDOR'
        : user.role === UserRole.DELIVERY_PARTNER
          ? 'DELIVERY_PARTNER'
          : 'CUSTOMER';

    const departmentCode =
      requesterType === 'VENDOR'
        ? 'SELLER_SUPPORT'
        : requesterType === 'DELIVERY_PARTNER'
          ? 'DELIVERY_SUPPORT'
          : 'CUSTOMER_SUPPORT';

    const priority = dto.priority ?? 'MEDIUM';
    const slaHours = priority === 'EMERGENCY' ? 1 : priority === 'HIGH' ? 4 : 24;

    const ticket = await this.ticketModel.create({
      ticketNumber: `TKT-${randomUUID().slice(0, 8).toUpperCase()}`,
      requesterId: user.userId,
      requesterType,
      requesterRole: user.role,
      departmentCode,
      orderId: dto.orderId?.trim() || null,
      category: category || 'GENERAL',
      subject,
      description,
      attachments: dto.attachments ?? [],
      priority,
      status: priority === 'EMERGENCY' ? 'ESCALATED' : 'OPEN',
      slaDueAt: new Date(Date.now() + slaHours * 3600 * 1000),
    });

    await this.processNotificationEvent(
      `ticket-create-${ticket.id}`,
      DomainEventName.SUPPORT_TICKET_CREATED,
      {
        userId: user.userId,
        ticketId: ticket.id,
        ticketNumber: ticket.ticketNumber,
        orderId: dto.orderId ?? undefined,
      },
    ).catch(() => undefined);

    return ticket;
  }

  private async lookupTicket(ticketRef: string, lean: true): Promise<Record<string, unknown> | null>;
  private async lookupTicket(ticketRef: string, lean: false): Promise<SupportTicketDocument | null>;
  private async lookupTicket(
    ticketRef: string,
    lean: boolean,
  ): Promise<SupportTicketDocument | Record<string, unknown> | null> {
    const cleanRef = ticketRef.trim();
    if (!cleanRef) {
      throw new NotFoundException('Please provide a valid Ticket ID or ticket number.');
    }

    const canQueryByNumber = typeof this.ticketModel.findOne === 'function';
    const isObjectId = Types.ObjectId.isValid(cleanRef);

    if (isObjectId || !canQueryByNumber) {
      const q = this.ticketModel.findById(cleanRef);
      return lean
        ? ((await q.lean()) as Record<string, unknown> | null)
        : ((await q) as SupportTicketDocument | null);
    }

    const q = this.ticketModel.findOne({ ticketNumber: cleanRef.toUpperCase() });
    return lean
      ? ((await q.lean()) as Record<string, unknown> | null)
      : ((await q) as SupportTicketDocument | null);
  }

  async getTicketForUser(
    user: RequestUserContext,
    ticketId: string,
  ): Promise<Record<string, unknown>> {
    const ticket = await this.lookupTicket(ticketId, true);
    if (!ticket) {
      throw new NotFoundException(
        'Support ticket not found. Please check your Ticket ID or ticket number.',
      );
    }

    const isSupportStaff = [
      UserRole.SUPER_ADMIN,
      UserRole.SUPPORT_MANAGER,
      UserRole.SUPPORT_AGENT,
    ].includes(user.role as UserRole);

    if (!isSupportStaff) {
      if (ticket.requesterId !== user.userId) {
        throw new ForbiddenException('Access denied to another user support ticket');
      }
      // Strip internal agent notes from non-staff responses
      const { internalNotes: _hidden, ...publicTicket } = ticket;
      return publicTicket;
    }

    return ticket;
  }

  async replyToTicket(user: RequestUserContext, ticketId: string, dto: TicketReplyDto) {
    const ticket = await this.lookupTicket(ticketId, false);
    if (!ticket) {
      throw new NotFoundException(
        'Support ticket not found. Please check your Ticket ID or ticket number.',
      );
    }

    const isSupportStaff = [
      UserRole.SUPER_ADMIN,
      UserRole.SUPPORT_MANAGER,
      UserRole.SUPPORT_AGENT,
    ].includes(user.role as UserRole);

    if (!isSupportStaff && ticket.requesterId !== user.userId) {
      throw new ForbiddenException('Cannot reply to another user ticket');
    }

    ticket.messages.push({
      senderId: user.userId,
      senderRole: user.role,
      body: dto.body,
      sentAt: new Date().toISOString(),
    });
    await ticket.save();

    if (ticket.requesterId !== user.userId) {
      await this.processNotificationEvent(
        `ticket-reply-${ticket.id}-${ticket.messages.length}`,
        DomainEventName.SUPPORT_TICKET_UPDATED,
        {
          userId: ticket.requesterId,
          ticketId: ticket.id,
          ticketNumber: ticket.ticketNumber,
        },
      ).catch(() => undefined);
    }

    const { internalNotes: _hidden, ...sanitized } = ticket.toObject();
    return isSupportStaff ? ticket : sanitized;
  }

  async addInternalNote(agent: RequestUserContext, ticketId: string, note: string) {
    const ticket = await this.ticketModel.findByIdAndUpdate(
      ticketId,
      {
        $push: {
          internalNotes: { agentId: agent.userId, note, createdAt: new Date().toISOString() },
        },
      },
      { new: true },
    );
    if (!ticket) throw new NotFoundException('Ticket not found');
    return ticket;
  }

  async assignTicket(ticketId: string, agentId: string) {
    const updated = await this.ticketModel.findByIdAndUpdate(
      ticketId,
      { $set: { assignedAgentId: agentId, status: 'ASSIGNED' } },
      { new: true },
    );
    if (!updated) throw new NotFoundException('Ticket not found');
    return updated;
  }

  private isAdminReviewer(user: RequestUserContext): boolean {
    if (user.permissions?.includes(Permission.PRODUCTS_MODERATE)) {
      return true;
    }
    return [
      UserRole.SUPER_ADMIN,
      UserRole.OPERATIONS_ADMIN,
      UserRole.PRODUCT_MODERATION_ADMIN,
      UserRole.SUPPORT_MANAGER,
      UserRole.SUPPORT_AGENT,
      UserRole.MARKETING_ADMIN,
    ].includes(user.role as UserRole);
  }

  private async syncProductRatingAvg(productId: string) {
    try {
      const approved = await this.reviewModel
        .find({ productId, moderationStatus: 'APPROVED' })
        .select('rating')
        .lean();
      const count = approved.length;
      const avg =
        count > 0
          ? Number((approved.reduce((sum, r) => sum + Number(r.rating || 0), 0) / count).toFixed(1))
          : 0;
      const filter = Types.ObjectId.isValid(productId)
        ? { _id: new Types.ObjectId(productId) }
        : { _id: productId as never };
      await this.reviewModel.db
        .collection('catalog_products')
        .updateOne(filter, { $set: { ratingAvg: avg } });
      await this.redis?.invalidatePrefix('catalog:').catch(() => undefined);
    } catch {
      // Non-blocking aggregation sync
    }
  }

  private async resolveCustomerDisplayName(userId: string, fallbackEmail?: string): Promise<string> {
    try {
      if (Types.ObjectId.isValid(userId)) {
        const userDoc = await this.reviewModel.db
          .collection('users')
          .findOne({ _id: new Types.ObjectId(userId) }, { projection: { fullName: 1 } });
        const fullName = typeof userDoc?.fullName === 'string' ? userDoc.fullName.trim() : '';
        if (fullName) return fullName;
      }
    } catch {
      // Ignore lookup failures
    }
    if (fallbackEmail) {
      const handle = fallbackEmail.split('@')[0]?.trim();
      if (handle) return handle;
    }
    return 'Samik Customer';
  }

  async createVerifiedReview(user: RequestUserContext, dto: CreateReviewDto) {
    const productFilter = Types.ObjectId.isValid(dto.productId)
      ? { _id: new Types.ObjectId(dto.productId) }
      : { _id: dto.productId as never };
    const productDoc = await this.reviewModel.db
      .collection('catalog_products')
      .findOne(productFilter, { projection: { _id: 1, vendorId: 1 } })
      .catch(() => null);

    const resolvedVendorId =
      dto.vendorId?.trim() || (productDoc?.vendorId ? String(productDoc.vendorId) : '');
    if (!resolvedVendorId) {
      throw new BadRequestException('Seller vendorId is required for product reviews');
    }

    const existingReview = await this.reviewModel
      .findOne({ productId: dto.productId, customerId: user.userId })
      .lean();
    if (existingReview) {
      throw new ConflictException(
        'You have already submitted a review for this product. Delete your existing review first to post a new one.',
      );
    }

    let verifiedPurchase = false;
    let verifiedOrderId: string | null = null;
    if (dto.orderId?.trim()) {
      const order = await this.prisma.order.findFirst({
        where: {
          id: dto.orderId.trim(),
          customerId: user.userId,
          suborders: { some: { vendorId: resolvedVendorId } },
        },
        select: { id: true },
      });
      if (!order) {
        throw new BadRequestException({
          message: 'Selected order does not match your account or seller',
          errorCode: 'VERIFIED_PURCHASE_REQUIRED',
        });
      }
      verifiedPurchase = true;
      verifiedOrderId = order.id;
    } else {
      const matchingOrder = await this.prisma.order
        .findFirst({
          where: {
            customerId: user.userId,
            suborders: {
              some: {
                items: {
                  some: { productId: dto.productId },
                },
              },
            },
          },
          orderBy: { createdAt: 'desc' },
          select: { id: true },
        })
        .catch(() => null);
      if (matchingOrder) {
        verifiedPurchase = true;
        verifiedOrderId = matchingOrder.id;
      }
    }

    const cleanComment = dto.comment.trim();
    if (cleanComment.length < 3) {
      throw new BadRequestException('Please write at least 3 characters for your review.');
    }

    const cleanImages = (dto.imageUrls ?? [])
      .map((u) => (typeof u === 'string' ? u.trim() : ''))
      .filter((u) => u.startsWith('http://') || u.startsWith('https://'))
      .slice(0, 6);

    const customerName = await this.resolveCustomerDisplayName(user.userId, user.email);

    try {
      const created = await this.reviewModel.create({
        productId: dto.productId,
        vendorId: resolvedVendorId,
        customerId: user.userId,
        customerName,
        orderId: verifiedOrderId,
        rating: dto.rating,
        comment: cleanComment,
        imageUrls: cleanImages,
        verifiedPurchase,
        moderationStatus: 'APPROVED',
      });
      await this.syncProductRatingAvg(dto.productId);
      return created;
    } catch (err) {
      if ((err as { code?: number })?.code === 11000) {
        throw new ConflictException(
          'You have already submitted a review for this product.',
        );
      }
      throw err;
    }
  }

  async deleteReview(user: RequestUserContext, reviewId: string) {
    const review = await this.reviewModel.findById(reviewId);
    if (!review) {
      throw new NotFoundException('Review not found');
    }

    const isAuthor = review.customerId === user.userId;
    const isAdmin = this.isAdminReviewer(user);
    if (!isAuthor && !isAdmin) {
      throw new ForbiddenException(
        'Only an admin or the customer who created this review can delete it.',
      );
    }

    await this.reviewModel.findByIdAndDelete(reviewId);
    await this.syncProductRatingAvg(review.productId);
    return {
      deleted: true,
      reviewId,
      productId: review.productId,
    };
  }

  async listReviewsAdmin(query?: {
    rating?: number;
    productId?: string;
    search?: string;
  }): Promise<Array<Record<string, unknown>>> {
    const filter: Record<string, unknown> = {};
    if (query?.rating && Number.isFinite(query.rating)) {
      filter.rating = Number(query.rating);
    }
    if (query?.productId?.trim()) {
      filter.productId = query.productId.trim();
    }
    if (query?.search?.trim()) {
      const escaped = query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { comment: { $regex: escaped, $options: 'i' } },
        { customerName: { $regex: escaped, $options: 'i' } },
      ];
    }

    const reviews = await this.reviewModel.find(filter).sort({ createdAt: -1 }).limit(150).lean();
    const productIds = Array.from(
      new Set(reviews.map((r) => String(r.productId)).filter((id) => Types.ObjectId.isValid(id))),
    );
    const products =
      productIds.length > 0
        ? await this.reviewModel.db
            .collection('catalog_products')
            .find(
              { _id: { $in: productIds.map((id) => new Types.ObjectId(id)) } },
              { projection: { _id: 1, name: 1, mainImageUrl: 1 } },
            )
            .toArray()
        : [];
    const prodMap = new Map(products.map((p) => [String(p._id), p]));

    return reviews.map((r) => {
      const prod = prodMap.get(String(r.productId));
      return {
        ...r,
        productName: (prod?.name as string | undefined) || null,
        productImageUrl: (prod?.mainImageUrl as string | undefined) || null,
      };
    });
  }

  async listProductReviews(productId: string) {
    return this.reviewModel
      .find({ productId, moderationStatus: 'APPROVED' })
      .sort({ createdAt: -1 })
      .lean();
  }

  createSignedMediaUpload(dto: SignedMediaRequestDto) {
    this.cloudinary.validateUploadRequest(dto.mimeType, dto.sizeBytes, dto.visibility);
    return this.cloudinary.createSignedUploadParams(dto.subFolder, dto.visibility);
  }

  async getSuperadminAnalytics(from?: string, to?: string) {
    const dateFilter: { gte?: Date; lte?: Date } = {};
    if (from) dateFilter.gte = new Date(from);
    if (to) dateFilter.lte = new Date(to);
    const createdWhere = Object.keys(dateFilter).length ? { createdAt: dateFilter } : {};

    const openTickets = await this.ticketModel.countDocuments({
      status: { $in: ['OPEN', 'ASSIGNED', 'ESCALATED'] },
    });

    try {
      const [
        totalOrders,
        completedOrders,
        cancelledOrders,
        revenueAgg,
        commissionAgg,
        deliveryEarningsAgg,
      ] = await Promise.all([
        this.prisma.order.count({ where: createdWhere }),
        this.prisma.order.count({ where: { ...createdWhere, status: 'COMPLETED' } }),
        this.prisma.order.count({ where: { ...createdWhere, status: 'CANCELLED' } }),
        this.prisma.order.aggregate({
          where: { ...createdWhere, paymentStatus: 'PAID' },
          _sum: { finalPayableAmount: true },
        }),
        this.prisma.vendorSuborder.aggregate({
          where: createdWhere,
          _sum: { commissionAmount: true },
        }),
        this.prisma.deliveryEarning.aggregate({
          where: createdWhere,
          _sum: { totalEarning: true },
        }),
      ]);

      return {
        currency: 'NPR',
        timezone: 'Asia/Kathmandu',
        sqlAvailable: true,
        orders: { total: totalOrders, completed: completedOrders, cancelled: cancelledOrders },
        gmv: revenueAgg._sum.finalPayableAmount?.toString() ?? '0.00',
        commissionRevenue: commissionAgg._sum.commissionAmount?.toString() ?? '0.00',
        deliveryPartnerEarningsTotal: deliveryEarningsAgg._sum.totalEarning?.toString() ?? '0.00',
        openSupportTickets: openTickets,
      };
    } catch {
      return {
        currency: 'NPR',
        timezone: 'Asia/Kathmandu',
        sqlAvailable: false,
        orders: { total: 0, completed: 0, cancelled: 0 },
        gmv: '0.00',
        commissionRevenue: '0.00',
        deliveryPartnerEarningsTotal: '0.00',
        openSupportTickets: openTickets,
      };
    }
  }

  async listAuditLogs() {
    try {
      return await this.prisma.auditRecord.findMany({ orderBy: { createdAt: 'desc' }, take: 100 });
    } catch {
      return [];
    }
  }

  async listTicketsAdmin(status?: string) {
    const filter = status ? { status } : {};
    return this.ticketModel.find(filter).sort({ createdAt: -1 }).limit(100).lean();
  }

  async listVendorReviews(user: RequestUserContext, rating?: number) {
    if (!user.vendorId) throw new ForbiddenException('Seller identity required');
    const allVendorReviews = await this.reviewModel
      .find({ vendorId: user.vendorId })
      .sort({ createdAt: -1 })
      .lean();

    const distribution: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let ratingSum = 0;
    let unansweredCount = 0;
    for (const r of allVendorReviews) {
      const star = Math.min(5, Math.max(1, Number(r.rating || 5)));
      distribution[star] = (distribution[star] ?? 0) + 1;
      ratingSum += star;
      if (!r.vendorReply) unansweredCount += 1;
    }

    const items = rating
      ? allVendorReviews.filter((r) => Number(r.rating) === Number(rating))
      : allVendorReviews;

    return {
      items,
      summary: {
        totalCount: allVendorReviews.length,
        averageRating:
          allVendorReviews.length > 0
            ? Number((ratingSum / allVendorReviews.length).toFixed(2))
            : 0,
        unansweredCount,
        ratingDistribution: distribution,
      },
    };
  }

  async replyToVendorReview(user: RequestUserContext, reviewId: string, dto: ReplyReviewDto) {
    const review = await this.reviewModel.findById(reviewId);
    if (!review) throw new NotFoundException('Review not found');
    assertVendorTenantIsolation(user, review.vendorId, false);
    review.vendorReply = dto.reply.trim();
    review.vendorRepliedAt = new Date();
    return review.save();
  }

  async createProductQuestion(user: RequestUserContext, dto: CreateQuestionDto) {
    return this.questionModel.create({
      productId: dto.productId,
      vendorId: dto.vendorId,
      customerId: user.userId,
      question: dto.question.trim(),
      status: 'UNANSWERED',
    });
  }

  async listPublicProductQuestions(productId: string) {
    return this.questionModel
      .find({ productId, status: 'ANSWERED' })
      .sort({ answeredAt: -1 })
      .limit(50)
      .lean();
  }

  async listVendorQuestions(user: RequestUserContext, status?: string) {
    if (!user.vendorId) throw new ForbiddenException('Seller identity required');
    const filter: Record<string, unknown> = { vendorId: user.vendorId };
    if (status && status !== 'ALL') {
      filter.status = status;
    }
    return this.questionModel.find(filter).sort({ createdAt: -1 }).limit(100).lean();
  }

  async answerVendorQuestion(user: RequestUserContext, questionId: string, dto: AnswerQuestionDto) {
    const q = await this.questionModel.findById(questionId);
    if (!q) throw new NotFoundException('Product question not found');
    assertVendorTenantIsolation(user, q.vendorId, false);
    q.answer = dto.answer.trim();
    q.answeredBy = user.userId;
    q.answeredAt = new Date();
    q.status = 'ANSWERED';
    return q.save();
  }

  /**
   * Subscribes a normalized email address to storefront flash deal updates,
   * rejecting active duplicate subscriptions with HTTP 409 Conflict.
   */
  async subscribeNewsletter(dto: SubscribeNewsletterDto, ipAddress?: string | null) {
    if (!this.newsletterModel) {
      throw new BadRequestException('Newsletter subscription service is unavailable');
    }

    const normalizedEmail = (dto.email || '').trim().toLowerCase();
    if (!normalizedEmail) {
      throw new BadRequestException('Please enter a valid email address.');
    }

    const source = dto.source?.trim() || 'website_footer';
    const duplicateError = {
      message: 'This email is already subscribed. Please use another email address.',
      errorCode: 'NEWSLETTER_ALREADY_SUBSCRIBED',
    };

    const existing = await this.newsletterModel.findOne({ email: normalizedEmail }).exec();
    if (existing && existing.status !== 'UNSUBSCRIBED') {
      throw new ConflictException(duplicateError);
    }

    let record: NewsletterSubscriptionDocument;
    if (existing) {
      existing.status = 'SUBSCRIBED';
      existing.source = source;
      existing.ipAddress = ipAddress ?? existing.ipAddress ?? null;
      existing.subscribedAt = new Date();
      record = await existing.save();
    } else {
      try {
        record = await this.newsletterModel.create({
          email: normalizedEmail,
          status: 'SUBSCRIBED',
          source,
          ipAddress: ipAddress ?? null,
          subscribedAt: new Date(),
        });
      } catch (error: unknown) {
        const mongoCode =
          typeof error === 'object' && error !== null && 'code' in error
            ? (error as { code?: number }).code
            : undefined;
        if (mongoCode === 11000) {
          throw new ConflictException(duplicateError);
        }
        throw error;
      }
    }

    return {
      subscribed: true,
      email: record.email,
      subscribedAt: record.subscribedAt,
      message: 'Subscribed to Samik Shopping flash deals!',
    };
  }
}
