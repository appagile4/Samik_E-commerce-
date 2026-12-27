import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import {
  normalizeSupportDepartmentCode,
  Permission,
  RequestUserContext,
  SUPPORT_DEPARTMENT_DEFAULT_PERMISSIONS,
  SUPPORT_ROLE_DEFAULT_PERMISSIONS,
  SupportDepartmentCode,
  SupportStaffRole,
  TicketAccessScope,
  UserRole,
} from '@app/common';
import { DomainEventName } from '@app/event-contracts';
import { SupportTicket, SupportTicketDocument } from '../schemas/engagement.schemas';
import {
  AdminCreateSupportStaffDto,
  AdminUpdateSupportStaffDto,
  AdminUpdateSupportStaffPasswordDto,
  AssignOrTransferTicketDto,
  EscalateTicketDto,
  ReviewInvestigationRequestDto,
  UpsertDepartmentDto,
  UpsertKnowledgeBaseDto,
  UpsertSlaRuleDto,
  UpsertSupportRoleDto,
} from './support.dto';
import {
  SupportActivityLog,
  SupportActivityLogDocument,
  SupportAssignmentRecord,
  SupportAssignmentDocument,
  SupportDepartment,
  SupportDepartmentDocument,
  SupportInternalNoteRecord,
  SupportInternalNoteDocument,
  SupportInvestigationRequest,
  SupportInvestigationDocument,
  SupportKnowledgeBaseArticle,
  SupportKnowledgeBaseDocument,
  SupportMessageRecord,
  SupportMessageDocument,
  SupportPermissionCatalog,
  SupportPermissionCatalogDocument,
  SupportRoleTemplate,
  SupportRoleTemplateDocument,
  SupportSlaRule,
  SupportSlaRuleDocument,
  SupportStaffProfile,
  SupportStaffProfileDocument,
} from './support.schemas';
import { SupportAuditNotifyService } from './support-audit-notify.service';
import { buildKnowledgeBaseUpsertFields, csvCell } from './support-helper';

const DEFAULT_PERMISSION_CATALOG: Array<{
  key: Permission;
  label: string;
  group: string;
  description: string;
}> = [
  { key: Permission.SUPPORT_CUSTOMER_VIEW_PROFILE, label: 'View Customer Profile', group: 'CUSTOMER', description: 'Inspect customer account details' },
  { key: Permission.SUPPORT_CUSTOMER_VIEW_CONTACT, label: 'View Customer Contact', group: 'CUSTOMER', description: 'Access phone and email details' },
  { key: Permission.SUPPORT_CUSTOMER_VIEW_ORDERS, label: 'View Customer Orders', group: 'CUSTOMER', description: 'Browse customer order list' },
  { key: Permission.SUPPORT_CUSTOMER_VIEW_ORDER_DETAILS, label: 'View Order Details', group: 'CUSTOMER', description: 'View order items and shipping tracking' },
  { key: Permission.SUPPORT_CUSTOMER_VIEW_PAYMENT, label: 'View Payment Status', group: 'CUSTOMER', description: 'Read-only payment reference status' },
  { key: Permission.SUPPORT_CUSTOMER_VIEW_REFUND, label: 'View Refund Status', group: 'CUSTOMER', description: 'Inspect customer refund pipeline' },
  { key: Permission.SUPPORT_CUSTOMER_VIEW_RETURNS, label: 'View Return Requests', group: 'CUSTOMER', description: 'Inspect customer return claims' },
  { key: Permission.SUPPORT_CUSTOMER_VIEW_REPLACEMENTS, label: 'View Replacement Requests', group: 'CUSTOMER', description: 'Inspect exchange/replacement records' },
  { key: Permission.SUPPORT_CUSTOMER_VIEW_COMPLAINTS, label: 'View Customer Complaints', group: 'CUSTOMER', description: 'Access complaint history' },
  { key: Permission.SUPPORT_CUSTOMER_REQUEST_REFUND, label: 'Request Refund Approval', group: 'CUSTOMER', description: 'Submit supervised refund review request to Finance' },
  { key: Permission.SUPPORT_CUSTOMER_REQUEST_REPLACEMENT, label: 'Request Replacement Approval', group: 'CUSTOMER', description: 'Submit replacement approval request' },
  { key: Permission.SUPPORT_CUSTOMER_RESOLUTION_NOTES, label: 'Add Resolution Notes', group: 'CUSTOMER', description: 'Document customer complaint resolution summary' },

  { key: Permission.SUPPORT_SELLER_VIEW_PROFILE, label: 'View Seller Profile', group: 'SELLER', description: 'Inspect seller store profile' },
  { key: Permission.SUPPORT_SELLER_VIEW_KYC, label: 'View Seller KYC Status', group: 'SELLER', description: 'Inspect seller onboarding verification state' },
  { key: Permission.SUPPORT_SELLER_VIEW_PRODUCTS, label: 'View Seller Products', group: 'SELLER', description: 'Inspect seller catalog listings' },
  { key: Permission.SUPPORT_SELLER_VIEW_ORDERS, label: 'View Seller Orders', group: 'SELLER', description: 'Inspect vendor fulfillment orders' },
  { key: Permission.SUPPORT_SELLER_VIEW_SETTLEMENTS, label: 'View Seller Settlements', group: 'SELLER', description: 'Read-only settlement schedule' },
  { key: Permission.SUPPORT_SELLER_VIEW_WALLET, label: 'View Seller Wallet Summary', group: 'SELLER', description: 'Read-only wallet ledger overview' },
  { key: Permission.SUPPORT_SELLER_VIEW_COMMISSIONS, label: 'View Commission Details', group: 'SELLER', description: 'Inspect commission calculation rates' },
  { key: Permission.SUPPORT_SELLER_VIEW_COMPLAINTS, label: 'View Seller Complaints', group: 'SELLER', description: 'View merchant disputes' },
  { key: Permission.SUPPORT_SELLER_REQUEST_SETTLEMENT_INV, label: 'Request Settlement Investigation', group: 'SELLER', description: 'Submit settlement investigation to Finance' },
  { key: Permission.SUPPORT_SELLER_REQUEST_PAYMENT_INV, label: 'Request Payment Investigation', group: 'SELLER', description: 'Submit seller payment review request' },

  { key: Permission.SUPPORT_DELIVERY_VIEW_PROFILE, label: 'View Delivery Partner Profile', group: 'DELIVERY', description: 'Inspect rider profile and vehicle info' },
  { key: Permission.SUPPORT_DELIVERY_VIEW_KYC, label: 'View Delivery KYC Status', group: 'DELIVERY', description: 'Inspect rider verification documents status' },
  { key: Permission.SUPPORT_DELIVERY_VIEW_DELIVERIES, label: 'View Assigned Deliveries', group: 'DELIVERY', description: 'Inspect active and past delivery assignments' },
  { key: Permission.SUPPORT_DELIVERY_VIEW_EARNINGS, label: 'View Delivery Earnings', group: 'DELIVERY', description: 'Read-only rider earnings summary' },
  { key: Permission.SUPPORT_DELIVERY_VIEW_WALLET, label: 'View Delivery Wallet', group: 'DELIVERY', description: 'Read-only delivery wallet balances' },
  { key: Permission.SUPPORT_DELIVERY_VIEW_PAYOUTS, label: 'View Payout History', group: 'DELIVERY', description: 'Read-only payout request status' },
  { key: Permission.SUPPORT_DELIVERY_VIEW_DISPUTES, label: 'View Delivery Disputes', group: 'DELIVERY', description: 'Access cancellation and rider complaints' },
  { key: Permission.SUPPORT_DELIVERY_REQUEST_PENALTY_REVIEW, label: 'Request Penalty Review', group: 'DELIVERY', description: 'Submit penalty review request to Ops/Finance' },
  { key: Permission.SUPPORT_DELIVERY_REQUEST_PAYOUT_INV, label: 'Request Payout Investigation', group: 'DELIVERY', description: 'Submit rider payout investigation ticket' },

  { key: Permission.SUPPORT_TICKETS_VIEW_ASSIGNED, label: 'View Assigned Tickets', group: 'GENERAL', description: 'Access tickets directly assigned to agent' },
  { key: Permission.SUPPORT_TICKETS_VIEW_TEAM, label: 'View Team Tickets', group: 'GENERAL', description: 'Access tickets across agent team' },
  { key: Permission.SUPPORT_TICKETS_VIEW_DEPARTMENT, label: 'View Department Tickets', group: 'GENERAL', description: 'Access all tickets within own department' },
  { key: Permission.SUPPORT_TICKETS_CREATE, label: 'Create Tickets', group: 'GENERAL', description: 'Create new tickets inside department' },
  { key: Permission.SUPPORT_TICKETS_REPLY, label: 'Reply to Tickets', group: 'GENERAL', description: 'Send public replies to ticket creator' },
  { key: Permission.SUPPORT_TICKETS_INTERNAL_NOTE, label: 'Add Internal Notes', group: 'GENERAL', description: 'Write staff-only internal notes' },
  { key: Permission.SUPPORT_TICKETS_UPLOAD, label: 'Upload Attachments', group: 'GENERAL', description: 'Attach screenshots/documents on tickets' },
  { key: Permission.SUPPORT_TICKETS_ASSIGN, label: 'Assign Tickets', group: 'GENERAL', description: 'Assign unassigned tickets inside department' },
  { key: Permission.SUPPORT_TICKETS_TRANSFER, label: 'Transfer Tickets', group: 'GENERAL', description: 'Transfer ticket to another agent in department' },
  { key: Permission.SUPPORT_TICKETS_ESCALATE, label: 'Escalate Tickets', group: 'GENERAL', description: 'Escalate urgent or blocked issues' },
  { key: Permission.SUPPORT_TICKETS_CLOSE, label: 'Close Tickets', group: 'GENERAL', description: 'Resolve and close completed tickets' },
  { key: Permission.SUPPORT_TICKETS_REOPEN, label: 'Reopen Tickets', group: 'GENERAL', description: 'Reopen closed tickets on follow-up' },
  { key: Permission.SUPPORT_ANALYTICS_VIEW, label: 'View Performance Analytics', group: 'GENERAL', description: 'Access department SLA and response charts' },
  { key: Permission.SUPPORT_REPORTS_EXPORT, label: 'Export Reports', group: 'GENERAL', description: 'Export authorized CSV support reports' },
];

@Injectable()
export class SupportAdminService implements OnModuleInit {
  private readonly logger = new Logger(SupportAdminService.name);

  constructor(
    @InjectModel(SupportDepartment.name)
    private readonly departmentModel: Model<SupportDepartmentDocument>,
    @InjectModel(SupportRoleTemplate.name)
    private readonly roleModel: Model<SupportRoleTemplateDocument>,
    @InjectModel(SupportPermissionCatalog.name)
    private readonly permModel: Model<SupportPermissionCatalogDocument>,
    @InjectModel(SupportStaffProfile.name)
    private readonly staffModel: Model<SupportStaffProfileDocument>,
    @InjectModel(SupportTicket.name)
    private readonly ticketModel: Model<SupportTicketDocument>,
    @InjectModel(SupportMessageRecord.name)
    private readonly messageModel: Model<SupportMessageDocument>,
    @InjectModel(SupportInternalNoteRecord.name)
    private readonly noteModel: Model<SupportInternalNoteDocument>,
    @InjectModel(SupportAssignmentRecord.name)
    private readonly assignmentModel: Model<SupportAssignmentDocument>,
    @InjectModel(SupportSlaRule.name)
    private readonly slaModel: Model<SupportSlaRuleDocument>,
    @InjectModel(SupportInvestigationRequest.name)
    private readonly investigationModel: Model<SupportInvestigationDocument>,
    @InjectModel(SupportKnowledgeBaseArticle.name)
    private readonly kbModel: Model<SupportKnowledgeBaseDocument>,
    @InjectModel(SupportActivityLog.name)
    private readonly activityModel: Model<SupportActivityLogDocument>,
    private readonly auditNotify: SupportAuditNotifyService,
  ) {}

  async onModuleInit() {
    await this.seedDefaults().catch((err) =>
      this.logger.warn(`Support defaults seed skipped: ${(err as Error).message}`),
    );
  }

  private async seedDefaults() {
    const coreDepts = [
      {
        code: SupportDepartmentCode.CUSTOMER_SUPPORT,
        name: 'Customer Support',
        description:
          'Handles customer orders, payment failures, refunds, returns, delivery delays, coupons & app help.',
        portalSlug: 'customer',
        isCore: true,
        autoAssignMode: 'WORKLOAD',
        categories: [
          'LOGIN_REGISTRATION',
          'ORDER_ISSUE',
          'PAYMENT_FAILURE',
          'REFUND_STATUS',
          'RETURN_REPLACEMENT',
          'DELIVERY_DELAY',
          'PRODUCT_COMPLAINT',
          'COUPON_DISCOUNT',
          'WALLET_TRANSACTION',
          'ACCOUNT_PROFILE',
          'APP_TECHNICAL',
        ],
      },
      {
        code: SupportDepartmentCode.SELLER_SUPPORT,
        name: 'Seller Support',
        description:
          'Handles seller onboarding, KYC verification, listings, catalog approvals, settlements & payout queries.',
        portalSlug: 'seller',
        isCore: true,
        autoAssignMode: 'WORKLOAD',
        categories: [
          'SELLER_ONBOARDING',
          'KYC_VERIFICATION',
          'PRODUCT_LISTING',
          'PRODUCT_MODERATION',
          'INVENTORY_STOCK',
          'SELLER_ORDERS',
          'COMMISSION_QUERY',
          'WALLET_SETTLEMENT',
          'WITHDRAWAL_PAYOUT',
          'RETURN_DISPUTE',
          'ACCOUNT_RESTRICTION',
          'AD_CAMPAIGN',
        ],
      },
      {
        code: SupportDepartmentCode.DELIVERY_SUPPORT,
        name: 'Delivery Partner Support',
        description:
          'Handles rider KYC, activation, pickup/delivery disputes, navigation issues, payouts, bonuses & penalties.',
        portalSlug: 'delivery',
        isCore: true,
        autoAssignMode: 'WORKLOAD',
        categories: [
          'RIDER_REGISTRATION',
          'KYC_DOCUMENTS',
          'ACCOUNT_ACTIVATION',
          'ORDER_ASSIGNMENT',
          'PICKUP_DELIVERY',
          'NAVIGATION_LOCATION',
          'EARNINGS_WALLET',
          'PAYOUT_QUERY',
          'INCENTIVE_BONUS',
          'PENALTY_DISPUTE',
          'CANCELLATION_DISPUTE',
          'APP_TECHNICAL',
        ],
      },
    ];

    for (const dept of coreDepts) {
      await this.departmentModel.updateOne(
        { code: dept.code },
        { $setOnInsert: { ...dept, isActive: true, createdBy: 'system', updatedBy: 'system' } },
        { upsert: true },
      );
    }

    const roleDefs = [
      {
        code: SupportStaffRole.SUPPORT_AGENT,
        name: 'Support Agent',
        description: 'Handles assigned department tickets and customer/partner replies.',
        permissions: SUPPORT_ROLE_DEFAULT_PERMISSIONS[SupportStaffRole.SUPPORT_AGENT],
      },
      {
        code: SupportStaffRole.SENIOR_SUPPORT_AGENT,
        name: 'Senior Support Agent',
        description: 'Handles escalated and team-level cases with closure/reopen rights.',
        permissions: SUPPORT_ROLE_DEFAULT_PERMISSIONS[SupportStaffRole.SENIOR_SUPPORT_AGENT],
      },
      {
        code: SupportStaffRole.SUPPORT_TEAM_LEADER,
        name: 'Support Team Leader',
        description: 'Supervises agents, assigns/transfers queues, and views department SLA.',
        permissions: SUPPORT_ROLE_DEFAULT_PERMISSIONS[SupportStaffRole.SUPPORT_TEAM_LEADER],
      },
      {
        code: SupportStaffRole.SUPPORT_MANAGER,
        name: 'Support Manager',
        description: 'Full department queue oversight, reporting exports, and escalations.',
        permissions: SUPPORT_ROLE_DEFAULT_PERMISSIONS[SupportStaffRole.SUPPORT_MANAGER],
      },
    ];

    for (const role of roleDefs) {
      await this.roleModel.updateOne(
        { code: role.code },
        { $setOnInsert: { ...role, isSystem: true, isActive: true, updatedBy: 'system' } },
        { upsert: true },
      );
    }

    for (const item of DEFAULT_PERMISSION_CATALOG) {
      await this.permModel.updateOne(
        { key: item.key },
        { $setOnInsert: item },
        { upsert: true },
      );
    }

    const slaDefaults = [
      { priority: 'URGENT', firstResponseMinutes: 15, resolutionMinutes: 180 },
      { priority: 'HIGH', firstResponseMinutes: 60, resolutionMinutes: 720 },
      { priority: 'MEDIUM', firstResponseMinutes: 240, resolutionMinutes: 1440 },
      { priority: 'LOW', firstResponseMinutes: 720, resolutionMinutes: 2880 },
    ];
    for (const dept of coreDepts) {
      for (const s of slaDefaults) {
        await this.slaModel.updateOne(
          { departmentCode: dept.code, category: 'ALL', priority: s.priority },
          {
            $setOnInsert: {
              departmentCode: dept.code,
              category: 'ALL',
              priority: s.priority,
              firstResponseMinutes: s.firstResponseMinutes,
              resolutionMinutes: s.resolutionMinutes,
              warningThresholdPercent: 80,
              isActive: true,
              updatedBy: 'system',
            },
          },
          { upsert: true },
        );
      }
    }

    const defaultKb = [
      {
        slug: 'customer-track-order-and-returns',
        title: 'How to Track Orders, Cancellations & 7-Day Returns',
        summary: 'Real-time order tracking, cancellation cutoffs, and eligible 7-day pickup return workflow on Samik.',
        content:
          'Customers can track every seller shipment independently in My Orders -> Order Details. Pre-dispatch items can be cancelled directly before packing begins. Delivered eligible items support Return or Replacement requests within the configured return window.',
        audience: 'CUSTOMER',
        departmentCode: SupportDepartmentCode.CUSTOMER_SUPPORT,
        category: 'ORDER_ISSUE',
        tags: ['tracking', 'returns', 'cancellation', 'order'],
        slaHint: 'Target First Response: 15 min • Resolution: 4 hours',
        steps: [
          'Confirm the exact Order Number (SHP-...) and suborder status in Customer Lookup.',
          'Check whether the seller suborder is still PLACED/PACKING (eligible for direct cancel) or OUT_FOR_DELIVERY/DELIVERED.',
          'For delivered items within the return window, guide the customer to Orders -> Order Details -> Request Return/Replacement with clear item photos.',
          'If courier status has not updated for >24 hours, link the order to this ticket and check Delivery Partner assignment details.',
        ],
        escalationCriteria:
          'Escalate to Team Leader or Logistics Support if suborder tracking is stalled >48 hours or marked Delivered without customer OTP confirmation.',
        replyTemplate:
          'Namaste {customerName},\n\nThank you for contacting Samik Customer Support regarding Order #{orderNumber}. Your shipment is currently in stage {status}. You can view live updates under My Orders -> Order Details.\n\nIf you need a return or replacement for an eligible delivered item, please submit it directly from Order Details with photos so our pickup team can schedule collection.\n\nWarm regards,\nSamik Customer Support',
      },
      {
        slug: 'customer-payment-deducted-esewa-khalti-fonepay',
        title: 'eSewa / Khalti / Fonepay Debited but Order Pending Payment',
        summary: 'SOP for reconciling wallet or bank deductions when checkout shows PENDING_PAYMENT or FAILED.',
        content:
          'Occasionally gateway webhooks lag during peak traffic or app switching on mobile. Verify the order payment gateway, ask for the gateway transaction reference screenshot, and avoid asking the customer to pay twice until verification completes.',
        audience: 'CUSTOMER',
        departmentCode: SupportDepartmentCode.CUSTOMER_SUPPORT,
        category: 'PAYMENT_FAILURE',
        tags: ['esewa', 'khalti', 'fonepay', 'payment', 'deducted'],
        slaHint: 'Target First Response: 15 min • Finance Reconciliation: 2-24 hours',
        steps: [
          'Open Customer Lookup and inspect paymentMethod and paymentStatus for the SHP order number.',
          'Collect the payment screenshot showing Transaction ID, timestamp, and deducted NPR amount.',
          'Check whether a duplicate order was created or if the single order remains in PENDING_PAYMENT.',
          'If payment was verified by the gateway but not synced to the order, submit a Payment Investigation request with the transaction reference.',
        ],
        escalationCriteria:
          'Escalate immediately to Finance / Payment Investigation if the amount exceeds NPR 5,000 or remains unreconciled after 24 hours.',
        replyTemplate:
          'Namaste {customerName},\n\nWe understand NPR {amount} was deducted via your payment app for Order #{orderNumber}. Please do not make a second payment while we verify the transaction.\n\nKindly reply with your Transaction Reference ID / screenshot so we can reconcile or process an automatic reversal to your original wallet/bank account.\n\nWarm regards,\nSamik Customer Support',
      },
      {
        slug: 'customer-refund-timeline-and-bank-reversal',
        title: 'Refund Approval Timelines & Wallet / Bank Reversal Rules',
        summary: 'Standard refund processing windows across eSewa, Khalti, Fonepay, cards, and COD bank transfers.',
        content:
          'Refunds trigger automatically once a return pickup passes QC or a prepaid order is cancelled. Wallet refunds (eSewa/Khalti) typically reflect within 24-72 hours, whereas bank/card reversals take 3-7 business days depending on the issuing bank.',
        audience: 'CUSTOMER',
        departmentCode: SupportDepartmentCode.CUSTOMER_SUPPORT,
        category: 'REFUND_STATUS',
        tags: ['refund', 'reversal', 'wallet', 'bank', 'timeline'],
        slaHint: 'Target First Response: 30 min • Standard Reversal Window: 24h-7d',
        steps: [
          'Verify return/cancellation status in Customer Lookup and confirm paymentStatus (PAID vs REFUNDED vs PENDING).',
          'Confirm original payment rail (eSewa/Khalti instant wallet vs Fonepay/Card/COD bank payout).',
          'If refund was approved >72 hours ago for eSewa/Khalti or >7 business days for bank/card, raise a REFUND_APPROVAL investigation.',
          'Never promise an exact bank clearing hour unless a verified gateway refund reference ID is present.',
        ],
        escalationCriteria:
          'Raise REFUND_APPROVAL investigation when pickup shows COMPLETED for >48 hours without refund initiation or when gateway reversal fails.',
        replyTemplate:
          'Namaste {customerName},\n\nYour refund request for Order #{orderNumber} has been reviewed. Refunds to eSewa/Khalti normally reflect within 24-72 hours after return inspection, and bank/card reversals within 3-7 business days.\n\nWe are tracking this under Ticket #{ticketNumber} and will share your reversal reference as soon as settlement completes.\n\nWarm regards,\nSamik Customer Support',
      },
      {
        slug: 'internal-customer-return-replacement-qc-sop',
        title: 'SOP: Handling Damaged, Wrong Item & Missing Unit Claims',
        summary: 'Internal verification checklist before approving return pickups, replacements, or partial refunds.',
        content:
          'Always verify unboxing photo/video evidence, check product seal condition, and confirm warehouse/seller stock before promising an instant replacement instead of a refund.',
        audience: 'INTERNAL',
        departmentCode: SupportDepartmentCode.CUSTOMER_SUPPORT,
        category: 'RETURN_REPLACEMENT',
        tags: ['internal', 'sop', 'return', 'replacement', 'damaged', 'qc'],
        slaHint: 'Internal SOP • Decision SLA: Within 4 business hours',
        steps: [
          'Check order delivery timestamp in Customer Lookup to verify eligibility within the return window.',
          'Inspect attached photos/screenshots for clear outer packaging label (SHP-...) and product defect or mismatch.',
          'Check if customer opted for Replacement vs Refund and verify whether seller has active inventory.',
          'Log an Internal Note summarizing evidence quality, then submit REFUND_APPROVAL or REPLACEMENT investigation if manual override is needed.',
        ],
        escalationCriteria:
          'Escalate to Return Manager / Fraud Review if customer has >=3 high-value missing-item claims in 30 days or tamper evidence appears.',
        replyTemplate:
          'Namaste {customerName},\n\nThank you for sharing the photos for Order #{orderNumber}. Our team has verified the item discrepancy and initiated your return/replacement workflow. Our rider will coordinate pickup shortly.\n\nWarm regards,\nSamik Customer Support',
      },
      {
        slug: 'internal-delivery-delay-otp-handover-sop',
        title: 'SOP: Delayed Delivery & Unverified OTP Handover Protocol',
        summary: 'Internal coordination steps with Delivery Support when parcels stall in transit or OTP fails.',
        content:
          'Customers frequently contact support when a rider marks a delivery attempt failed or when arrival exceeds estimated delivery time. Never cancel an active DISPATCHED order without checking live rider status first.',
        audience: 'INTERNAL',
        departmentCode: SupportDepartmentCode.CUSTOMER_SUPPORT,
        category: 'DELIVERY_DELAY',
        tags: ['internal', 'sop', 'delivery', 'otp', 'rider', 'delay'],
        slaHint: 'Urgent Dispatch Check • SLA: 15 min callback',
        steps: [
          'Verify customer delivery phone number and Kathmandu/province address accuracy in Customer Lookup.',
          'Check suborder status (PACKING, READY_FOR_PICKUP, PICKED_UP, OUT_FOR_DELIVERY).',
          'Add an Internal Note with updated landmark/alternate phone if unreachable, and escalate to Delivery Support if stuck >24 hours.',
          'Remind customers never to share their delivery OTP before physically inspecting outer package integrity for COD orders.',
        ],
        escalationCriteria:
          'Escalate immediately as HIGH/URGENT if marked DELIVERED without customer receipt or rider unreachable for >12 hours.',
        replyTemplate:
          'Namaste {customerName},\n\nWe apologize for the delivery delay on Order #{orderNumber}. We have coordinated with our dispatch team and shared your contact confirmation for priority delivery.\n\nPlease share the 4/6-digit Delivery OTP only when our rider hands over your parcel in person.\n\nWarm regards,\nSamik Customer Support',
      },
      {
        slug: 'internal-customer-account-otp-security-sop',
        title: 'SOP: Account Login, OTP Lockout & Cross-Portal Guardrails',
        summary: 'How to troubleshoot customer sign-in errors, OTP delays, and cross-portal access blocks safely.',
        content:
          'Shopixo enforces strict role isolation between Customer, Seller, Delivery, and Admin logins. Verify which portal the user tried to sign into and never ask for or reveal account passwords or OTP codes.',
        audience: 'INTERNAL',
        departmentCode: SupportDepartmentCode.CUSTOMER_SUPPORT,
        category: 'LOGIN_REGISTRATION',
        tags: ['internal', 'otp', 'login', 'security', 'account'],
        slaHint: 'Security Priority • Never request OTP or password',
        steps: [
          'Look up the customer email or +977 mobile number in Customer Lookup to verify account status (ACTIVE vs SUSPENDED).',
          'Confirm the user is signing in on the Customer app/website login flow (Sellers/Riders must use their dedicated portals).',
          'If email OTP fails, confirm spam folder check and verify registered email spelling without exposing redacted contact to unverified callers.',
          'Escalate suspected unauthorized access or account takeover immediately using Escalate to Supervisor.',
        ],
        escalationCriteria:
          'Escalate to Super Admin / Security immediately if the customer reports unauthorized orders, password changes, or suspicious logins.',
        replyTemplate:
          'Namaste {customerName},\n\nYour Samik customer account is verified. Please ensure you sign in from the main Customer Sign In page using your registered email or mobile number. For your security, we will never ask for your password or OTP.\n\nWarm regards,\nSamik Customer Support',
      },
      {
        slug: 'seller-settlement-and-kyc-guidelines',
        title: 'Seller KYC Verification & Settlement Cycles',
        summary: 'Requirements for PAN/VAT approval, catalog moderation, and weekly wallet payouts.',
        content:
          'Upload legible Citizenship/Passport, Business Registration, and PAN/VAT documents. Delivered non-returned order proceeds settle automatically to your Seller Wallet.',
        audience: 'SELLER',
        departmentCode: SupportDepartmentCode.SELLER_SUPPORT,
        category: 'WALLET_SETTLEMENT',
        tags: ['kyc', 'settlement', 'payout', 'seller'],
        slaHint: 'Seller Support SLA: 60 min first response',
        steps: [
          'Verify Seller KYC status and uploaded PAN/VAT legibility in Seller Lookup.',
          'Confirm delivered order hold period has cleared before releasing wallet balance.',
          'Raise SETTLEMENT_INVESTIGATION for mismatched commission or delayed payout UTR.',
        ],
        escalationCriteria: 'Escalate payouts delayed >72 hours after scheduled batch to Finance Ops.',
        replyTemplate:
          'Namaste Partner,\n\nThank you for contacting Samik Seller Support. We have checked your settlement status and documented your payout reference under Ticket #{ticketNumber}.\n\nWarm regards,\nSamik Seller Support',
      },
      {
        slug: 'seller-product-moderation-and-rejection-appeals',
        title: 'Catalog Product Moderation & Rejection Appeals',
        summary: 'How product review rejection reasons work and how sellers fix & resubmit listings cleanly.',
        content:
          'Products rejected by Catalog Moderation include an explicit rejection reason visible inside Seller Notifications and Product Details. Sellers should fix image resolution, brand authorization, MRP/tax accuracy, or restricted claims before resubmitting.',
        audience: 'SELLER',
        departmentCode: SupportDepartmentCode.SELLER_SUPPORT,
        category: 'PRODUCT_MODERATION',
        tags: ['product', 'moderation', 'rejected', 'catalog'],
        slaHint: 'Catalog Query SLA: 2 hours • Re-review: 24 hours',
        steps: [
          'Look up the seller account in Seller Lookup and check account KYC approval status.',
          'Review the rejection notification reason cited on the product SKU.',
          'Guide the seller to update images, category/brand match, or compliance details and resubmit from Seller Dashboard -> Products.',
        ],
        escalationCriteria: 'Escalate suspected false-positive trademark or category moderation blocks to Product Moderation Admin.',
        replyTemplate:
          'Namaste Partner,\n\nWe reviewed your listing inquiry under Ticket #{ticketNumber}. Please update the highlighted product details in Seller Dashboard -> Products as noted in the moderation feedback and resubmit for approval.\n\nWarm regards,\nSamik Seller Support',
      },
      {
        slug: 'seller-kyc-verification-and-bank-approval',
        title: 'Seller KYC Document Standards & Bank Verification',
        summary: 'Checklist for business registration, PAN/VAT certificates, and matching payout bank accounts.',
        content:
          'All seller payouts require a verified Nepali business PAN/VAT certificate and a bank account title matching the registered proprietor or private limited entity.',
        audience: 'SELLER',
        departmentCode: SupportDepartmentCode.SELLER_SUPPORT,
        category: 'KYC_VERIFICATION',
        tags: ['kyc', 'pan', 'vat', 'bank', 'verification'],
        slaHint: 'KYC Query SLA: 60 min first response',
        steps: [
          'Check seller onboarding & KYC status in Seller Lookup using email, store name, or PAN number.',
          'Confirm Citizenship/Company Registration, PAN/VAT, and bank cheque/statement clarity.',
          'If KYC was rejected for blurry scans, instruct the seller to re-upload clear PNG/JPG/PDF scans under Onboarding.',
        ],
        escalationCriteria: 'Escalate bank mismatch or stalled KYC applications >48 hours to Vendor Verification Admin.',
        replyTemplate:
          'Namaste Partner,\n\nThank you for reaching out regarding Seller KYC under Ticket #{ticketNumber}. Please verify that your PAN/VAT certificate and payout bank account name match your registered business entity before resubmitting.\n\nWarm regards,\nSamik Seller Support',
      },
      {
        slug: 'internal-seller-settlement-commission-dispute-sop',
        title: 'SOP: Investigating Commission Discrepancies & Withheld Payouts',
        summary: 'Internal Seller Support runbook for auditing commission tiers, COD fees, and settlement holds.',
        content:
          'Seller Support agents must never directly credit or debit seller wallets. Audit order delivery completion, return-window hold expiration, and category commission rate before submitting a Finance investigation.',
        audience: 'INTERNAL',
        departmentCode: SupportDepartmentCode.SELLER_SUPPORT,
        category: 'COMMISSION_QUERY',
        tags: ['internal', 'sop', 'commission', 'settlement', 'finance'],
        slaHint: 'Internal Finance SLA • Submit investigation within 4h',
        steps: [
          'Verify Vendor ID, store name, and commission rate in Seller Lookup.',
          'Confirm associated order delivery completion date and check whether any return/dispute hold applies.',
          'Use Submit Investigation -> SETTLEMENT_INVESTIGATION or PAYMENT_INVESTIGATION with exact suborder & payout reference.',
          'Log detailed calculation breakdown inside Private Internal Staff Notes.',
        ],
        escalationCriteria: 'Escalate settlement variances above NPR 5,000 or gateway webhook failures immediately via Escalate + Investigation Request.',
        replyTemplate:
          'Namaste Partner,\n\nWe have logged your commission and settlement review under Ticket #{ticketNumber} and forwarded your transaction references to Finance Operations for verification.\n\nWarm regards,\nSamik Seller Support',
      },
      {
        slug: 'internal-seller-order-handover-otp-sop',
        title: 'SOP: Seller Order Packing, Rider Handover OTP & Return Disputes',
        summary: 'Handling pickup OTP confirmation failures, rider wait delays, and damaged return disputes.',
        content:
          'Riders confirm seller pickup using the Samik Handover OTP before an order transitions to Out for Delivery. Never ask sellers to release parcels without verified OTP handover.',
        audience: 'INTERNAL',
        departmentCode: SupportDepartmentCode.SELLER_SUPPORT,
        category: 'SELLER_ORDERS',
        tags: ['internal', 'sop', 'otp', 'handover', 'pickup', 'returns'],
        slaHint: 'Dispatch Priority • SLA: 30 min response',
        steps: [
          'Verify the exact Suborder Number (SHP-...-V1) and linked seller in Seller Lookup.',
          'Confirm seller marked the package Ready for Pickup cleanly.',
          'If rider arrived without matching OTP or disputed return condition, collect clear package photos and escalate to Delivery Support / Return Manager.',
        ],
        escalationCriteria: 'Escalate missing-parcel handover disputes immediately to Operations & Delivery Ops.',
        replyTemplate:
          'Namaste Partner,\n\nThank you for reporting this pickup/order query on Ticket #{ticketNumber}. Please release shipments only after verifying the rider Handover OTP on your Seller Orders screen. Our dispatch team is coordinating follow-up now.\n\nWarm regards,\nSamik Seller Support',
      },
      {
        slug: 'delivery-partner-payout-and-penalty-disputes',
        title: 'Delivery Partner Earnings, COD Handover & Penalty Disputes',
        summary: 'How rider per-parcel incentives, COD cash settlement, and penalty reviews work.',
        content:
          'Complete customer OTP verification on delivery. If an unfair SLA/cancellation penalty appears, open a Delivery Dispute ticket with your Delivery ID for Ops review.',
        audience: 'DELIVERY',
        departmentCode: SupportDepartmentCode.DELIVERY_SUPPORT,
        category: 'PENALTY_DISPUTE',
        tags: ['rider', 'earnings', 'penalty', 'cod'],
        slaHint: 'Delivery Support SLA: 30 min response',
        steps: [
          'Verify Rider ID, active assignment logs, and OTP timestamp in Delivery Lookup.',
          'Inspect GPS arrival trail and seller handover timestamp before reversing SLA deductions.',
          'Submit PENALTY_REVIEW investigation with evidence for verified false-positive penalties.',
        ],
        escalationCriteria: 'Escalate disputed security deposits or COD mismatches > NPR 2,000 to Delivery Ops Manager.',
        replyTemplate:
          'Namaste Rider Partner,\n\nWe have reviewed your Delivery ID under Ticket #{ticketNumber} and submitted your log evidence for Delivery Ops review.\n\nWarm regards,\nSamik Delivery Support',
      },
      {
        slug: 'delivery-partner-kyc-and-security-deposit-refund',
        title: 'Rider KYC Verification, Rejection & Security Deposit Refunds',
        summary: 'Explains driving license/vehicle RC approval rules and automatic deposit refund tracking.',
        content:
          'Motorized delivery partners require valid Driving License, Vehicle RC, Insurance, and Citizenship verification. Rejected applicants who paid a verified security deposit can track refund progress inside the Samik Delivery app.',
        audience: 'DELIVERY',
        departmentCode: SupportDepartmentCode.DELIVERY_SUPPORT,
        category: 'KYC_DOCUMENTS',
        tags: ['kyc', 'deposit', 'refund', 'vehicle', 'license'],
        slaHint: 'Rider KYC & Deposit SLA: 60 min response',
        steps: [
          'Look up the rider by phone, email, Partner Code (DLV-...), or plate number in Delivery Partner Lookup.',
          'Confirm KYC status (PENDING / APPROVED / REJECTED) and verify whether a security deposit payment was captured.',
          'Submit PAYOUT_INVESTIGATION if a verified deposit refund stays REFUND_PENDING or MANUAL_REFUND_REQUIRED > 3 business days.',
        ],
        escalationCriteria: 'Escalate eSewa/Khalti deposit gateway reconciliation errors to Finance & Delivery Ops Admin.',
        replyTemplate:
          'Namaste Rider Partner,\n\nWe checked your KYC and Security Deposit record under Ticket #{ticketNumber}. Any verified refundable security deposit is processed back to your original payment rail and live status updates appear directly in your Samik Delivery app.\n\nWarm regards,\nSamik Delivery Support',
      },
      {
        slug: 'delivery-partner-pickup-handover-otp-guide',
        title: 'Seller Pickup OTP, Customer Delivery OTP & COD Handling Guide',
        summary: 'Step-by-step protocol for seller pickup OTP, customer handover OTP, and COD cash collection.',
        content:
          'Riders receive one active delivery assignment at a time, collect the parcel using Seller Pickup OTP, collect exact COD NPR amount if applicable, and complete Delivery OTP at the customer doorstep.',
        audience: 'DELIVERY',
        departmentCode: SupportDepartmentCode.DELIVERY_SUPPORT,
        category: 'PICKUP_DELIVERY',
        tags: ['pickup', 'otp', 'cod', 'handover', 'delivery'],
        slaHint: 'Live Dispatch Support • SLA: 15 min response',
        steps: [
          'Look up the active delivery job in Delivery Partner Lookup using Rider ID, phone, or Suborder ID.',
          'Confirm rider arrived at verified seller pin before requesting pickup OTP reset or customer callback.',
          'Never advise a rider to leave an OTP-protected parcel unattended or mark DELIVERED prematurely.',
        ],
        escalationCriteria: 'Escalate unreachable customer >15 min at drop location or suspected COD cash fraud immediately to Delivery Ops.',
        replyTemplate:
          'Namaste Rider Partner,\n\nThank you for contacting Samik Delivery Support on Ticket #{ticketNumber}. Please complete seller pickup OTP before departing the store and verify Customer OTP upon final parcel handover.\n\nWarm regards,\nSamik Delivery Support',
      },
      {
        slug: 'internal-delivery-assignment-and-penalty-review-sop',
        title: 'SOP: Reviewing Order Assignment Locks & Unfair SLA Penalties',
        summary: 'Internal Delivery Support runbook for assignment offer timeouts, GPS freshness, and penalty reversals.',
        content:
          'The Samik dispatch engine allows one active delivery offer or job per rider at a time and tracks GPS freshness + road ETA. Use this SOP before raising a PENALTY_REVIEW request.',
        audience: 'INTERNAL',
        departmentCode: SupportDepartmentCode.DELIVERY_SUPPORT,
        category: 'ORDER_ASSIGNMENT',
        tags: ['internal', 'sop', 'assignment', 'penalty', 'gps'],
        slaHint: 'Internal Dispatch SOP • Review within 2 hours',
        steps: [
          'Open Delivery Partner Lookup to inspect dutyStatus, online state, vehicleType, active deliveries, and assignedZoneName.',
          'Review attached timestamps/screenshots showing store wait delays or road/weather blockage.',
          'Add an Internal Note with GPS/handover findings and submit Supervision -> PENALTY_REVIEW with exact Delivery ID.',
        ],
        escalationCriteria: 'Escalate repeat system assignment failures or stuck active delivery locks after completion to Delivery Ops Engineering.',
        replyTemplate:
          'Namaste Rider Partner,\n\nWe verified your assignment and duty status under Ticket #{ticketNumber}. Our team has submitted your penalty dispute with timestamp evidence for Delivery Ops review.\n\nWarm regards,\nSamik Delivery Support',
      },
      {
        slug: 'internal-delivery-cod-settlement-payout-sop',
        title: 'SOP: COD Reconciliation Holds & Weekly Rider Payout Investigation',
        summary: 'Internal checklist before escalating withheld rider payouts or unsettled COD cash balances.',
        content:
          'Weekly rider settlements automatically deduct unremitted COD cash or pending compliance holds. Delivery Support must verify completed deliveries and COD receipts before raising PAYOUT_INVESTIGATION.',
        audience: 'INTERNAL',
        departmentCode: SupportDepartmentCode.DELIVERY_SUPPORT,
        category: 'PAYOUT_QUERY',
        tags: ['internal', 'sop', 'payout', 'cod', 'earnings'],
        slaHint: 'Finance Escalation SLA • Within 4 business hours',
        steps: [
          'Verify rider userId, partnerCode, and recent deliveries in Delivery Partner Lookup.',
          'Confirm all DELIVERED COD jobs show completed settlement before investigating payout hold.',
          'Submit Supervised Investigation -> PAYOUT_INVESTIGATION with exact payout batch reference.',
        ],
        escalationCriteria: 'Escalate payout discrepancies above NPR 2,000 or duplicate deductions to Finance & Super Admin.',
        replyTemplate:
          'Namaste Rider Partner,\n\nYour earnings and COD settlement inquiry has been documented under Ticket #{ticketNumber} and forwarded to our Finance team for reconciliation.\n\nWarm regards,\nSamik Delivery Support',
      },
    ];
    for (const kb of defaultKb) {
      await this.kbModel.updateOne(
        { slug: kb.slug },
        {
          $setOnInsert: {
            ...kb,
            isPublished: true,
            createdBy: 'system',
            updatedBy: 'system',
          },
        },
        { upsert: true },
      );
      await this.kbModel.updateOne(
        {
          slug: kb.slug,
          createdBy: 'system',
          $or: [{ replyTemplate: { $in: [null, ''] } }, { steps: { $size: 0 } }],
        },
        {
          $set: {
            category: kb.category,
            steps: kb.steps,
            replyTemplate: kb.replyTemplate,
            escalationCriteria: kb.escalationCriteria,
            slaHint: kb.slaHint,
            tags: kb.tags,
          },
        },
      );
    }
  }

  private mapDepartmentToUserRole(deptCode: string, supportRole: string): UserRole {
    if (supportRole === SupportStaffRole.SUPPORT_MANAGER) return UserRole.SUPPORT_MANAGER;
    if (deptCode === SupportDepartmentCode.CUSTOMER_SUPPORT) return UserRole.CUSTOMER_SUPPORT;
    if (deptCode === SupportDepartmentCode.SELLER_SUPPORT) return UserRole.SELLER_SUPPORT;
    if (deptCode === SupportDepartmentCode.DELIVERY_SUPPORT) {
      return UserRole.DELIVERY_SUPPORT_EXECUTIVE;
    }
    return UserRole.SUPPORT_AGENT;
  }

  async createSupportStaff(
    dto: AdminCreateSupportStaffDto,
    actor: RequestUserContext,
    ipAddress = '',
  ) {
    const deptCode = normalizeSupportDepartmentCode(dto.departmentCode);
    if (!deptCode) throw new BadRequestException('Valid department code is required');

    const dept = await this.departmentModel.findOne({ code: deptCode, isActive: true }).lean();
    if (!dept) {
      throw new NotFoundException(`Support department "${deptCode}" not found or inactive`);
    }

    const roleTemplate = await this.roleModel
      .findOne({ code: dto.supportRole.trim().toUpperCase(), isActive: true })
      .lean();
    if (!roleTemplate) {
      throw new BadRequestException(`Support role template "${dto.supportRole}" is not configured`);
    }

    const deptDefaults =
      SUPPORT_DEPARTMENT_DEFAULT_PERMISSIONS[deptCode as SupportDepartmentCode] ?? [];
    const effectivePermissions =
      dto.permissions && dto.permissions.length > 0
        ? Array.from(new Set(dto.permissions))
        : Array.from(new Set([...(roleTemplate.permissions || []), ...deptDefaults]));

    const userRole = this.mapDepartmentToUserRole(deptCode, roleTemplate.code);

    const existingEmail = await this.staffModel.exists({
      email: dto.email.trim().toLowerCase(),
      archivedAt: null,
    });
    if (existingEmail) {
      throw new ConflictException('A support staff profile with this email already exists');
    }

    const initialPassword = dto.password?.trim() || undefined;

    const identityRes = await this.auditNotify.callIdentityInternal<{
      userId: string;
      email: string;
      employeeId: string;
      supportDepartment: string;
      supportRole: string;
      permissions: string[];
      accountStatus: string;
      passwordConfigured?: boolean;
      invitationExpiresAt: string | null;
    }>('POST', '/auth/internal/provision-user', {
      email: dto.email.trim().toLowerCase(),
      fullName: dto.fullName.trim(),
      phone: dto.mobileNumber?.trim(),
      avatarUrl: dto.profileImage,
      role: userRole,
      permissions: effectivePermissions,
      accountType: 'SUPPORT',
      employeeId: dto.employeeId?.trim().toUpperCase(),
      supportDepartment: deptCode,
      supportRole: roleTemplate.code,
      ticketAccessScope: dto.ticketAccessScope || TicketAccessScope.DEPARTMENT,
      supervisorId: dto.supervisorId,
      maxActiveTickets: dto.maxActiveTickets ?? 25,
      joiningDate: dto.joiningDate,
      internalNotes: dto.internalNotes,
      accountStatus: initialPassword ? 'ACTIVE' : 'PENDING_ACTIVATION',
      password: initialPassword,
      createdBy: actor.userId,
    });

    const profile = await this.staffModel.create({
      userId: identityRes.userId,
      employeeId: identityRes.employeeId,
      fullName: dto.fullName.trim(),
      email: identityRes.email,
      mobileNumber: dto.mobileNumber?.trim(),
      profileImage: dto.profileImage,
      departmentCode: deptCode,
      supportRole: roleTemplate.code,
      permissions: effectivePermissions,
      ticketAccessScope: dto.ticketAccessScope || TicketAccessScope.DEPARTMENT,
      supervisorId: dto.supervisorId,
      teamName: dto.teamName,
      maxActiveTickets: dto.maxActiveTickets ?? 25,
      accountStatus: identityRes.accountStatus || (initialPassword ? 'ACTIVE' : 'PENDING_ACTIVATION'),
      joiningDate: dto.joiningDate ? new Date(dto.joiningDate) : new Date(),
      internalNotes: dto.internalNotes,
      createdBy: actor.userId,
      updatedBy: actor.userId,
    });

    await this.auditNotify.recordActivity({
      actorId: actor.userId,
      actorRole: actor.role,
      action: 'SUPPORT_STAFF_CREATED',
      targetType: 'SUPPORT_STAFF',
      targetId: profile.userId,
      afterData: {
        employeeId: profile.employeeId,
        email: profile.email,
        departmentCode: profile.departmentCode,
        supportRole: profile.supportRole,
        permissions: profile.permissions,
        accountStatus: profile.accountStatus,
        passwordConfiguredByAdmin: Boolean(initialPassword),
      },
      ipAddress,
    });

    return {
      profile,
      invitationExpiresAt: identityRes.invitationExpiresAt,
      passwordConfigured: Boolean(initialPassword),
      message: initialPassword
        ? 'Support staff account created and activated with the configured password.'
        : 'Support staff account provisioned. Activation invitation sent to email (pending password setup).',
    };
  }

  async listSupportStaff(query: {
    departmentCode?: string;
    status?: string;
    search?: string;
  }): Promise<Array<Record<string, unknown>>> {
    const filter: Record<string, unknown> = { archivedAt: null };
    if (query.departmentCode && query.departmentCode !== 'ALL') {
      filter.departmentCode = normalizeSupportDepartmentCode(query.departmentCode);
    }
    if (query.status && query.status !== 'ALL') {
      filter.accountStatus = query.status;
    }
    if (query.search?.trim()) {
      const rx = new RegExp(query.search.trim(), 'i');
      filter.$or = [{ fullName: rx }, { email: rx }, { employeeId: rx }];
    }

    const staff = await this.staffModel.find(filter).sort({ createdAt: -1 }).lean();
    if (staff.length === 0) return [];

    // Sync live activation status & lastLogin from identity_users collection
    const usersCol = this.staffModel.db.collection('identity_users');
    const userDocs = await usersCol
      .find(
        { email: { $in: staff.map((s) => s.email) } },
        {
          projection: {
            email: 1,
            accountStatus: 1,
            activationPending: 1,
            lastLoginAt: 1,
            lastLoginIp: 1,
            isActive: 1,
            isSuspended: 1,
            passwordHash: 1,
            adminVisiblePasswordEncrypted: 1,
          },
        },
      )
      .toArray();
    const userMap = new Map(userDocs.map((u) => [String(u.email).toLowerCase(), u]));

    const result: Array<Record<string, unknown>> = [];
    for (const s of staff) {
      const idUser = userMap.get(s.email.toLowerCase());
      let liveStatus = s.accountStatus;
      if (idUser) {
        if (idUser.isSuspended) liveStatus = 'SUSPENDED';
        else if (idUser.accountStatus === 'ACTIVE' && idUser.isActive) liveStatus = 'ACTIVE';
        else if (idUser.activationPending) liveStatus = 'PENDING_ACTIVATION';
        if (liveStatus !== s.accountStatus) {
          await this.staffModel.updateOne({ _id: s._id }, { $set: { accountStatus: liveStatus } });
        }
      }
      result.push({
        ...s,
        accountStatus: liveStatus,
        lastLoginAt: idUser?.lastLoginAt ?? null,
        lastLoginIp: idUser?.lastLoginIp ?? null,
        hasPassword: Boolean(idUser?.passwordHash),
        canRevealPassword: Boolean(idUser?.adminVisiblePasswordEncrypted),
      });
    }
    return result;
  }

  async getSupportStaffDetail(userId: string) {
    const profile = await this.staffModel.findOne({ userId }).lean();
    if (!profile) throw new NotFoundException('Support staff profile not found');

    const [
      currentTickets,
      assignments,
      notes,
      logs,
      idUser,
      sessions,
    ] = await Promise.all([
      this.ticketModel.find({ assignedAgentId: userId }).sort({ updatedAt: -1 }).limit(50).lean(),
      this.assignmentModel.find({ $or: [{ toAgentId: userId }, { fromAgentId: userId }] }).sort({ createdAt: -1 }).limit(80).lean(),
      this.noteModel.find({ authorId: userId }).sort({ createdAt: -1 }).limit(50).lean(),
      this.activityModel
        .find({ $or: [{ actorId: userId }, { targetId: userId }] })
        .sort({ createdAt: -1 })
        .limit(80)
        .lean(),
      this.staffModel.db
        .collection('identity_users')
        .findOne(
          { email: profile.email },
          {
            projection: {
              lastLoginAt: 1,
              lastLoginIp: 1,
              accountStatus: 1,
              activationPending: 1,
              isActive: 1,
              isSuspended: 1,
              passwordHash: 1,
              adminVisiblePasswordEncrypted: 1,
            },
          },
        ),
      this.staffModel.db
        .collection('identity_user_sessions')
        .find({ userId })
        .sort({ createdAt: -1 })
        .limit(20)
        .project({ refreshTokenHash: 0 })
        .toArray(),
    ]);

    const passwordStatus = {
      hasPassword: Boolean(idUser?.passwordHash),
      canRevealPassword: Boolean(idUser?.adminVisiblePasswordEncrypted),
      activationPending: Boolean(idUser?.activationPending),
    };
    const safeIdentityState = idUser
      ? {
          _id: idUser._id,
          lastLoginAt: idUser.lastLoginAt ?? null,
          lastLoginIp: idUser.lastLoginIp ?? null,
          accountStatus: idUser.accountStatus,
          activationPending: Boolean(idUser.activationPending),
          isActive: Boolean(idUser.isActive),
          isSuspended: Boolean(idUser.isSuspended),
        }
      : null;

    return {
      profile,
      identityState: safeIdentityState,
      passwordStatus,
      loginHistory: sessions,
      currentTickets,
      assignmentHistory: assignments,
      internalNotesWritten: notes,
      activityLogs: logs,
    };
  }

  async getSupportStaffPassword(
    userId: string,
    actor: RequestUserContext,
    ipAddress = '',
  ) {
    const profile = await this.staffModel.findOne({ userId }).lean();
    if (!profile) throw new NotFoundException('Support staff profile not found');

    const res = await this.auditNotify.callIdentityInternal<{
      userId: string;
      email: string;
      hasPassword: boolean;
      password: string | null;
      activationPending: boolean;
      accountStatus: string;
    }>('GET', `/auth/internal/users/${userId}/managed-password`);

    await this.auditNotify.recordActivity({
      actorId: actor.userId,
      actorRole: actor.role,
      action: 'SUPPORT_STAFF_PASSWORD_VIEWED',
      targetType: 'SUPPORT_STAFF',
      targetId: userId,
      afterData: {
        employeeId: profile.employeeId,
        email: profile.email,
        passwordAvailable: Boolean(res.password),
      },
      ipAddress,
    });

    return {
      userId: profile.userId,
      employeeId: profile.employeeId,
      fullName: profile.fullName,
      email: profile.email,
      hasPassword: res.hasPassword,
      password: res.password,
      activationPending: res.activationPending,
      accountStatus: res.accountStatus,
    };
  }

  async updateSupportStaffPassword(
    userId: string,
    dto: AdminUpdateSupportStaffPasswordDto,
    actor: RequestUserContext,
    ipAddress = '',
  ) {
    const trimmed = dto.password.trim();
    if (trimmed.length < 8) {
      throw new BadRequestException('Password must be at least 8 characters');
    }
    if (dto.confirmPassword !== undefined && dto.confirmPassword !== dto.password) {
      throw new BadRequestException('Password and confirm password do not match');
    }

    const profile = await this.staffModel.findOne({ userId });
    if (!profile) throw new NotFoundException('Support staff profile not found');

    const res = await this.auditNotify.callIdentityInternal<{
      updated: boolean;
      userId: string;
      email: string;
      accountStatus: string;
      sessionsRevoked: boolean;
      hasPassword: boolean;
    }>('PATCH', `/auth/internal/users/${userId}/managed-password`, {
      password: trimmed,
      revokeSessions: dto.revokeSessions ?? true,
      actorId: actor.userId,
    });

    if (res.accountStatus && res.accountStatus !== profile.accountStatus) {
      profile.accountStatus = res.accountStatus;
      profile.updatedBy = actor.userId;
      await profile.save();
    }

    await this.auditNotify.recordActivity({
      actorId: actor.userId,
      actorRole: actor.role,
      action: 'SUPPORT_STAFF_PASSWORD_CHANGED',
      targetType: 'SUPPORT_STAFF',
      targetId: userId,
      afterData: {
        employeeId: profile.employeeId,
        email: profile.email,
        accountStatus: profile.accountStatus,
        sessionsRevoked: res.sessionsRevoked,
      },
      ipAddress,
    });

    return {
      updated: true,
      userId: profile.userId,
      accountStatus: profile.accountStatus,
      sessionsRevoked: res.sessionsRevoked,
      hasPassword: true,
    };
  }

  async updateSupportStaff(
    userId: string,
    dto: AdminUpdateSupportStaffDto,
    actor: RequestUserContext,
    ipAddress = '',
  ) {
    const existing = await this.staffModel.findOne({ userId });
    if (!existing) throw new NotFoundException('Support staff profile not found');
    const beforeSnapshot = {
      departmentCode: existing.departmentCode,
      supportRole: existing.supportRole,
      permissions: existing.permissions,
      ticketAccessScope: existing.ticketAccessScope,
      accountStatus: existing.accountStatus,
    };

    const nextDept = dto.departmentCode
      ? normalizeSupportDepartmentCode(dto.departmentCode) || existing.departmentCode
      : existing.departmentCode;
    const nextSupportRole = dto.supportRole
      ? dto.supportRole.trim().toUpperCase()
      : existing.supportRole;
    const mappedRole = this.mapDepartmentToUserRole(nextDept, nextSupportRole);

    const securityPayload: Record<string, unknown> = {
      role: mappedRole,
      supportDepartment: nextDept,
      supportRole: nextSupportRole,
      actorId: actor.userId,
    };
    if (dto.permissions !== undefined) {
      securityPayload.permissions = Array.from(new Set(dto.permissions));
      existing.permissions = securityPayload.permissions as string[];
    }
    if (dto.ticketAccessScope !== undefined) {
      securityPayload.ticketAccessScope = dto.ticketAccessScope;
      existing.ticketAccessScope = dto.ticketAccessScope;
    }
    if (dto.supervisorId !== undefined) {
      securityPayload.supervisorId = dto.supervisorId;
      existing.supervisorId = dto.supervisorId;
    }
    if (dto.maxActiveTickets !== undefined) {
      securityPayload.maxActiveTickets = dto.maxActiveTickets;
      existing.maxActiveTickets = dto.maxActiveTickets;
    }
    if (dto.fullName !== undefined) {
      securityPayload.fullName = dto.fullName.trim();
      existing.fullName = dto.fullName.trim();
    }
    if (dto.mobileNumber !== undefined) {
      securityPayload.phone = dto.mobileNumber.trim();
      existing.mobileNumber = dto.mobileNumber.trim();
    }
    if (dto.profileImage !== undefined) {
      securityPayload.avatarUrl = dto.profileImage;
      existing.profileImage = dto.profileImage;
    }
    if (dto.teamName !== undefined) existing.teamName = dto.teamName;
    if (dto.internalNotes !== undefined) existing.internalNotes = dto.internalNotes;

    if (dto.accountStatus !== undefined) {
      existing.accountStatus = dto.accountStatus;
      securityPayload.accountStatus = dto.accountStatus;
      if (dto.accountStatus === 'SUSPENDED') {
        securityPayload.isSuspended = true;
        securityPayload.suspensionReason = dto.reason || 'Suspended by Super Admin';
        securityPayload.revokeSessions = true;
      } else if (dto.accountStatus === 'DEACTIVATED' || dto.accountStatus === 'ARCHIVED') {
        securityPayload.isActive = false;
        securityPayload.revokeSessions = true;
        if (dto.accountStatus === 'ARCHIVED') existing.archivedAt = new Date();
      } else if (dto.accountStatus === 'ACTIVE') {
        securityPayload.isSuspended = false;
        securityPayload.isActive = true;
      }
    }

    if (nextDept !== existing.departmentCode || dto.permissions !== undefined) {
      securityPayload.revokeSessions = dto.accountStatus === 'SUSPENDED';
    }

    existing.departmentCode = nextDept;
    existing.supportRole = nextSupportRole;
    existing.updatedBy = actor.userId;

    await this.auditNotify.callIdentityInternal(
      'PATCH',
      `/auth/internal/users/${userId}/security`,
      securityPayload,
    );
    await existing.save();

    if (dto.permissions !== undefined || nextDept !== beforeSnapshot.departmentCode) {
      await this.auditNotify.dispatchSupportNotification(DomainEventName.STAFF_PERMISSIONS_CHANGED, {
        userId,
        departmentCode: nextDept,
        supportRole: nextSupportRole,
      });
    }
    if (dto.accountStatus === 'SUSPENDED') {
      await this.auditNotify.dispatchSupportNotification(DomainEventName.STAFF_ACCOUNT_SUSPENDED, {
        userId,
        reason: dto.reason || 'Account suspended by Super Admin',
      });
    }

    await this.auditNotify.recordActivity({
      actorId: actor.userId,
      actorRole: actor.role,
      action:
        dto.accountStatus === 'SUSPENDED'
          ? 'SUPPORT_STAFF_SUSPENDED'
          : 'SUPPORT_STAFF_UPDATED',
      targetType: 'SUPPORT_STAFF',
      targetId: userId,
      beforeData: beforeSnapshot,
      afterData: {
        departmentCode: existing.departmentCode,
        supportRole: existing.supportRole,
        permissions: existing.permissions,
        ticketAccessScope: existing.ticketAccessScope,
        accountStatus: existing.accountStatus,
      },
      reason: dto.reason,
      ipAddress,
    });

    return existing.toObject();
  }

  async resendSupportInvite(userId: string, actor: RequestUserContext, ipAddress = '') {
    const profile = await this.staffModel.findOne({ userId });
    if (!profile) throw new NotFoundException('Support staff profile not found');

    const res = await this.auditNotify.callIdentityInternal<{ resent: boolean; expiresAt: string }>(
      'POST',
      `/auth/internal/users/${userId}/resend-invite`,
      { actorId: actor.userId },
    );
    profile.accountStatus = 'PENDING_ACTIVATION';
    profile.updatedBy = actor.userId;
    await profile.save();

    await this.auditNotify.recordActivity({
      actorId: actor.userId,
      actorRole: actor.role,
      action: 'SUPPORT_INVITE_RESENT',
      targetType: 'SUPPORT_STAFF',
      targetId: userId,
      afterData: { expiresAt: res.expiresAt },
      ipAddress,
    });

    return res;
  }

  async listDepartments(includeInactive = false) {
    const filter = includeInactive ? {} : { isActive: true };
    return this.departmentModel.find(filter).sort({ isCore: -1, name: 1 }).lean();
  }

  async upsertDepartment(dto: UpsertDepartmentDto, actor: RequestUserContext, ipAddress = '') {
    const code = normalizeSupportDepartmentCode(dto.code);
    if (!code) throw new BadRequestException('Invalid department code');
    const portalSlug =
      dto.portalSlug?.trim().toLowerCase() || code.toLowerCase().replace(/_support$/, '');

    const doc = await this.departmentModel.findOneAndUpdate(
      { code },
      {
        $set: {
          name: dto.name.trim(),
          description: dto.description?.trim() ?? '',
          portalSlug,
          isActive: dto.isActive ?? true,
          autoAssignMode: dto.autoAssignMode ?? 'WORKLOAD',
          categories: dto.categories ?? [],
          updatedBy: actor.userId,
        },
        $setOnInsert: { createdBy: actor.userId, isCore: false },
      },
      { upsert: true, new: true },
    );

    await this.auditNotify.recordActivity({
      actorId: actor.userId,
      actorRole: actor.role,
      action: 'SUPPORT_DEPARTMENT_UPSERTED',
      targetType: 'SUPPORT_DEPARTMENT',
      targetId: code,
      afterData: { name: doc.name, autoAssignMode: doc.autoAssignMode, isActive: doc.isActive },
      ipAddress,
    });

    return doc;
  }

  async listRoles() {
    return this.roleModel.find().sort({ name: 1 }).lean();
  }

  async upsertRole(dto: UpsertSupportRoleDto, actor: RequestUserContext, ipAddress = '') {
    const code = dto.code.trim().toUpperCase().replace(/\s+/g, '_');
    const updated = await this.roleModel.findOneAndUpdate(
      { code },
      {
        $set: {
          name: dto.name.trim(),
          description: dto.description?.trim() ?? '',
          permissions: Array.from(new Set(dto.permissions)),
          isActive: dto.isActive ?? true,
          updatedBy: actor.userId,
        },
      },
      { upsert: true, new: true },
    );

    await this.auditNotify.recordActivity({
      actorId: actor.userId,
      actorRole: actor.role,
      action: 'SUPPORT_ROLE_UPDATED',
      targetType: 'SUPPORT_ROLE',
      targetId: code,
      afterData: { permissions: updated.permissions },
      ipAddress,
    });
    return updated;
  }

  async listPermissionsCatalog() {
    return this.permModel.find().sort({ group: 1, key: 1 }).lean();
  }

  async listSlaRules(departmentCode?: string) {
    const filter: Record<string, unknown> = {};
    if (departmentCode && departmentCode !== 'ALL') {
      filter.departmentCode = normalizeSupportDepartmentCode(departmentCode);
    }
    return this.slaModel.find(filter).sort({ departmentCode: 1, priority: 1 }).lean();
  }

  async upsertSlaRule(dto: UpsertSlaRuleDto, actor: RequestUserContext, ipAddress = '') {
    const departmentCode = normalizeSupportDepartmentCode(dto.departmentCode);
    if (!departmentCode) throw new BadRequestException('Department code required');
    const category = (dto.category || 'ALL').trim().toUpperCase();

    const doc = await this.slaModel.findOneAndUpdate(
      { departmentCode, category, priority: dto.priority },
      {
        $set: {
          firstResponseMinutes: dto.firstResponseMinutes,
          resolutionMinutes: dto.resolutionMinutes,
          warningThresholdPercent: dto.warningThresholdPercent ?? 80,
          isActive: dto.isActive ?? true,
          updatedBy: actor.userId,
        },
      },
      { upsert: true, new: true },
    );

    await this.auditNotify.recordActivity({
      actorId: actor.userId,
      actorRole: actor.role,
      action: 'SUPPORT_SLA_UPDATED',
      targetType: 'SUPPORT_SLA',
      targetId: `${departmentCode}:${category}:${dto.priority}`,
      afterData: {
        firstResponseMinutes: doc.firstResponseMinutes,
        resolutionMinutes: doc.resolutionMinutes,
      },
      ipAddress,
    });
    return doc;
  }

  async listAllTicketsAdmin(query: {
    departmentCode?: string;
    status?: string;
    priority?: string;
    assignedAgentId?: string;
    category?: string;
    search?: string;
    page?: number;
    limit?: number;
  }) {
    const filter: Record<string, unknown> = {};
    if (query.departmentCode && query.departmentCode !== 'ALL') {
      filter.departmentCode = normalizeSupportDepartmentCode(query.departmentCode);
    }
    if (query.status && query.status !== 'ALL') filter.status = query.status;
    if (query.priority && query.priority !== 'ALL') filter.priority = query.priority;
    if (query.assignedAgentId === 'UNASSIGNED') filter.assignedAgentId = null;
    else if (query.assignedAgentId && query.assignedAgentId !== 'ALL') {
      filter.assignedAgentId = query.assignedAgentId;
    }
    if (query.category && query.category !== 'ALL') {
      filter.category = query.category.toUpperCase();
    }
    if (query.search?.trim()) {
      const rx = new RegExp(query.search.trim(), 'i');
      filter.$or = [
        { ticketNumber: rx },
        { subject: rx },
        { requesterId: rx },
        { orderId: rx },
      ];
    }

    const page = Math.max(1, Number(query.page || 1));
    const limit = Math.min(100, Math.max(1, Number(query.limit || 25)));
    const [items, total] = await Promise.all([
      this.ticketModel
        .find(filter)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      this.ticketModel.countDocuments(filter),
    ]);

    return { items, total, page, limit };
  }

  async getAdminTicketFullView(ticketId: string) {
    const ticket = await this.ticketModel.findById(ticketId).lean();
    if (!ticket) throw new NotFoundException('Ticket not found');

    const [messages, internalNotes, assignments, investigations] = await Promise.all([
      this.messageModel.find({ ticketId }).sort({ createdAt: 1 }).lean(),
      this.noteModel.find({ ticketId }).sort({ createdAt: 1 }).lean(),
      this.assignmentModel.find({ ticketId }).sort({ createdAt: -1 }).lean(),
      this.investigationModel.find({ ticketId }).sort({ createdAt: -1 }).lean(),
    ]);

    return { ticket, messages, internalNotes, assignments, investigations };
  }

  async adminOverrideAssignTicket(
    ticketId: string,
    dto: AssignOrTransferTicketDto,
    actor: RequestUserContext,
    ipAddress = '',
  ) {
    const ticket = await this.ticketModel.findById(ticketId);
    if (!ticket) throw new NotFoundException('Ticket not found');

    const staff = await this.staffModel.findOne({ userId: dto.agentUserId, archivedAt: null }).lean();
    if (!staff || staff.accountStatus !== 'ACTIVE') {
      throw new BadRequestException('Target support agent must exist and have ACTIVE status');
    }

    const previousAgent = ticket.assignedAgentId;
    ticket.assignedAgentId = staff.userId;
    ticket.departmentCode = staff.departmentCode;
    ticket.assignedTeam = staff.teamName ?? null;
    ticket.supervisorId = staff.supervisorId ?? null;
    if (['NEW', 'OPEN', 'REOPENED'].includes(ticket.status)) {
      ticket.status = 'ASSIGNED';
    }
    await ticket.save();

    if (previousAgent && previousAgent !== staff.userId) {
      await this.staffModel.updateOne(
        { userId: previousAgent, activeTicketCount: { $gt: 0 } },
        { $inc: { activeTicketCount: -1 } },
      );
    }
    if (previousAgent !== staff.userId) {
      await this.staffModel.updateOne(
        { userId: staff.userId },
        { $inc: { activeTicketCount: 1 }, $set: { lastAssignedAt: new Date() } },
      );
    }

    await this.assignmentModel.create({
      ticketId: ticket.id,
      ticketNumber: ticket.ticketNumber,
      fromAgentId: previousAgent || undefined,
      toAgentId: staff.userId,
      toAgentName: staff.fullName,
      departmentCode: staff.departmentCode,
      assignedBy: actor.userId,
      assignmentMode: 'ADMIN_OVERRIDE',
      reason: dto.reason || 'Super Admin assignment override',
    });

    await this.auditNotify.dispatchSupportNotification(DomainEventName.SUPPORT_TICKET_ASSIGNED, {
      userId: staff.userId,
      ticketId: ticket.id,
      ticketNumber: ticket.ticketNumber,
      departmentCode: staff.departmentCode,
    });

    await this.auditNotify.recordActivity({
      actorId: actor.userId,
      actorRole: actor.role,
      action: 'SUPPORT_ADMIN_OVERRIDE_ASSIGN',
      targetType: 'TICKET',
      targetId: ticket.id,
      ticketId: ticket.id,
      beforeData: { assignedAgentId: previousAgent },
      afterData: { assignedAgentId: staff.userId, departmentCode: staff.departmentCode },
      reason: dto.reason || 'Admin override',
      ipAddress,
    });

    return ticket.toObject();
  }

  async adminEscalateTicket(
    ticketId: string,
    dto: EscalateTicketDto,
    actor: RequestUserContext,
    ipAddress = '',
  ) {
    const ticket = await this.ticketModel.findById(ticketId);
    if (!ticket) throw new NotFoundException('Ticket not found');
    ticket.status = 'ESCALATED';
    ticket.priority = 'URGENT';
    ticket.escalationLevel = Math.max(ticket.escalationLevel || 0, dto.escalationLevel ?? 1);
    ticket.escalatedAt = new Date();
    ticket.escalatedBy = actor.userId;
    if (dto.escalateToAgentId) ticket.assignedAgentId = dto.escalateToAgentId;
    await ticket.save();

    await this.auditNotify.dispatchSupportNotification(DomainEventName.SUPPORT_TICKET_ESCALATED, {
      userId: ticket.assignedAgentId || ticket.requesterId,
      ticketId: ticket.id,
      ticketNumber: ticket.ticketNumber,
      reason: dto.reason,
    });

    await this.auditNotify.recordActivity({
      actorId: actor.userId,
      actorRole: actor.role,
      action: 'SUPPORT_ADMIN_ESCALATED',
      targetType: 'TICKET',
      targetId: ticket.id,
      ticketId: ticket.id,
      reason: dto.reason,
      ipAddress,
    });

    return ticket.toObject();
  }

  async listInvestigationRequests(departmentCode?: string, status?: string) {
    const filter: Record<string, unknown> = {};
    if (departmentCode && departmentCode !== 'ALL') {
      filter.departmentCode = normalizeSupportDepartmentCode(departmentCode);
    }
    if (status && status !== 'ALL') filter.status = status;
    return this.investigationModel.find(filter).sort({ createdAt: -1 }).limit(100).lean();
  }

  async reviewInvestigationRequest(
    id: string,
    dto: ReviewInvestigationRequestDto,
    actor: RequestUserContext,
    ipAddress = '',
  ) {
    const req = await this.investigationModel.findById(id);
    if (!req) throw new NotFoundException('Investigation request not found');
    const prev = req.status;
    req.status = dto.status;
    req.reviewedBy = actor.userId;
    req.reviewNote = dto.reviewNote;
    await req.save();

    await this.auditNotify.recordActivity({
      actorId: actor.userId,
      actorRole: actor.role,
      action: 'SUPPORT_INVESTIGATION_REVIEWED',
      targetType: 'INVESTIGATION_REQUEST',
      targetId: req.id,
      ticketId: req.ticketId,
      beforeData: { status: prev },
      afterData: { status: req.status, reviewNote: dto.reviewNote },
      ipAddress,
    });

    return req.toObject();
  }

  async listKnowledgeBaseAdmin(audience?: string) {
    const filter: Record<string, unknown> = {};
    if (audience && audience !== 'ALL') filter.audience = audience.toUpperCase();
    return this.kbModel.find(filter).sort({ createdAt: -1 }).lean();
  }

  async upsertKnowledgeBase(dto: UpsertKnowledgeBaseDto, actor: RequestUserContext) {
    const { slug, setFields } = buildKnowledgeBaseUpsertFields(dto, actor.userId);

    return this.kbModel.findOneAndUpdate(
      { slug },
      {
        $set: setFields,
        $setOnInsert: { createdBy: actor.userId },
      },
      { upsert: true, new: true },
    );
  }

  async listActivityLogs(query: {
    actorId?: string;
    ticketId?: string;
    action?: string;
    limit?: number;
  }) {
    const filter: Record<string, unknown> = {};
    if (query.actorId) filter.actorId = query.actorId;
    if (query.ticketId) filter.ticketId = query.ticketId;
    if (query.action) filter.action = query.action;
    const limit = Math.min(200, Math.max(1, Number(query.limit || 80)));
    return this.activityModel.find(filter).sort({ createdAt: -1 }).limit(limit).lean();
  }

  async exportTicketsCsv(departmentCode?: string): Promise<string> {
    const filter: Record<string, unknown> = {};
    if (departmentCode && departmentCode !== 'ALL') {
      filter.departmentCode = normalizeSupportDepartmentCode(departmentCode);
    }
    const tickets = await this.ticketModel.find(filter).sort({ createdAt: -1 }).limit(1000).lean();
    const header = [
      'Ticket Number',
      'Department',
      'Subject',
      'Category',
      'Priority',
      'Status',
      'Requester Role',
      'Assigned Agent ID',
      'SLA Breached',
      'CSAT Rating',
      'Created At',
      'Resolved At',
    ].join(',');
    const rows = tickets.map((t) =>
      [
        csvCell(t.ticketNumber),
        csvCell(t.departmentCode),
        csvCell(t.subject),
        csvCell(t.category),
        csvCell(t.priority),
        csvCell(t.status),
        csvCell(t.requesterRole),
        csvCell(t.assignedAgentId || 'UNASSIGNED'),
        csvCell(Boolean(t.slaBreached)),
        csvCell(t.csatRating ?? ''),
        csvCell((t as unknown as { createdAt?: Date }).createdAt?.toISOString?.() || ''),
        csvCell(t.resolvedAt ? new Date(t.resolvedAt).toISOString() : ''),
      ].join(','),
    );
    return [header, ...rows].join('\n');
  }
}
