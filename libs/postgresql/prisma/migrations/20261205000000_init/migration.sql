-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "PaymentMethodType" AS ENUM ('ESEWA', 'KHALTI', 'FONEPAY', 'COD');

-- CreateEnum
CREATE TYPE "PaymentStatusType" AS ENUM ('PENDING', 'INITIATED', 'PROCESSING', 'PAID', 'FAILED', 'CANCELLED', 'REFUND_PENDING', 'PARTIALLY_REFUNDED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "OrderStatusType" AS ENUM ('PENDING_PAYMENT', 'CONFIRMED', 'PARTIALLY_FULFILLED', 'COMPLETED', 'CANCELLED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "SuborderStatusType" AS ENUM ('PENDING_PAYMENT', 'PLACED', 'ACCEPTED', 'PROCESSING', 'READY_FOR_PICKUP', 'DISPATCHED', 'DELIVERED', 'CANCELLED', 'RETURN_REQUESTED', 'RETURNED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "ReservationStatusType" AS ENUM ('RESERVED', 'COMMITTED', 'RELEASED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "LedgerDirection" AS ENUM ('CREDIT', 'DEBIT');

-- CreateEnum
CREATE TYPE "WithdrawalStatusType" AS ENUM ('REQUESTED', 'UNDER_REVIEW', 'APPROVED', 'PROCESSING', 'PAID', 'REJECTED', 'FAILED');

-- CreateEnum
CREATE TYPE "PayoutCycleType" AS ENUM ('WEEKLY', 'MONTHLY');

-- CreateEnum
CREATE TYPE "ReturnStatusType" AS ENUM ('REQUESTED', 'UNDER_REVIEW', 'APPROVED', 'REJECTED', 'PICKUP_SCHEDULED', 'PICKED_UP', 'REFUNDED');

-- CreateTable
CREATE TABLE "Order" (
    "id" UUID NOT NULL,
    "orderNumber" VARCHAR(40) NOT NULL,
    "customerId" VARCHAR(64) NOT NULL,
    "currency" VARCHAR(8) NOT NULL DEFAULT 'NPR',
    "paymentMethod" "PaymentMethodType" NOT NULL,
    "paymentStatus" "PaymentStatusType" NOT NULL DEFAULT 'PENDING',
    "status" "OrderStatusType" NOT NULL DEFAULT 'PENDING_PAYMENT',
    "productSubtotal" DECIMAL(14,2) NOT NULL,
    "productDiscount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "vendorDiscount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "platformDiscount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "couponDiscount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "couponCode" VARCHAR(64),
    "discountFundingType" VARCHAR(32),
    "shippingFee" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "deliveryFee" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "packagingFee" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "platformServiceFee" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "taxAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "paymentProcessingFee" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "codFee" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "finalPayableAmount" DECIMAL(14,2) NOT NULL,
    "codEligible" BOOLEAN NOT NULL DEFAULT false,
    "codIneligibleReason" VARCHAR(255),
    "pricingSnapshotJson" JSONB NOT NULL,
    "idempotencyKey" VARCHAR(128),
    "placedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "Order_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliveryAddressSnapshot" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "fullName" VARCHAR(150) NOT NULL,
    "phone" VARCHAR(30) NOT NULL,
    "province" VARCHAR(80) NOT NULL,
    "district" VARCHAR(80) NOT NULL,
    "municipality" VARCHAR(120) NOT NULL,
    "wardNumber" INTEGER NOT NULL,
    "street" VARCHAR(200) NOT NULL,
    "houseNumber" VARCHAR(60),
    "landmark" VARCHAR(200),
    "latitude" DECIMAL(10,7) NOT NULL,
    "longitude" DECIMAL(10,7) NOT NULL,
    "deliveryInstructions" VARCHAR(500),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeliveryAddressSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VendorSuborder" (
    "id" UUID NOT NULL,
    "suborderNumber" VARCHAR(48) NOT NULL,
    "orderId" UUID NOT NULL,
    "vendorId" VARCHAR(64) NOT NULL,
    "storeId" VARCHAR(64) NOT NULL,
    "status" "SuborderStatusType" NOT NULL DEFAULT 'PENDING_PAYMENT',
    "subtotalAmount" DECIMAL(14,2) NOT NULL,
    "discountAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "deliveryFee" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "packagingFee" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "taxAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "commissionAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "commissionRatePct" DECIMAL(6,3) NOT NULL DEFAULT 0,
    "vendorNetPayable" DECIMAL(14,2) NOT NULL,
    "payableAmount" DECIMAL(14,2) NOT NULL,
    "distanceKm" DECIMAL(8,3) NOT NULL,
    "deliveryPartnerId" VARCHAR(64),
    "deliveryOtpHash" VARCHAR(128),
    "acceptedAt" TIMESTAMPTZ(6),
    "readyForPickupAt" TIMESTAMPTZ(6),
    "dispatchedAt" TIMESTAMPTZ(6),
    "deliveredAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "VendorSuborder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderItem" (
    "id" UUID NOT NULL,
    "suborderId" UUID NOT NULL,
    "productId" VARCHAR(64) NOT NULL,
    "variantId" VARCHAR(64) NOT NULL,
    "sku" VARCHAR(80) NOT NULL,
    "productTitle" VARCHAR(255) NOT NULL,
    "variantLabel" VARCHAR(255),
    "categoryId" VARCHAR(64) NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unitMrp" DECIMAL(14,2) NOT NULL,
    "unitSellingPrice" DECIMAL(14,2) NOT NULL,
    "discountAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "taxAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "lineTotal" DECIMAL(14,2) NOT NULL,
    "commissionRatePct" DECIMAL(6,3) NOT NULL DEFAULT 0,
    "commissionAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderStatusHistory" (
    "id" UUID NOT NULL,
    "suborderId" UUID NOT NULL,
    "fromStatus" "SuborderStatusType",
    "toStatus" "SuborderStatusType" NOT NULL,
    "actorId" VARCHAR(64) NOT NULL,
    "actorRole" VARCHAR(48) NOT NULL,
    "reason" VARCHAR(500),
    "metadataJson" JSONB,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderStatusHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "OrderCancellation" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "suborderId" UUID,
    "requestedBy" VARCHAR(64) NOT NULL,
    "requesterRole" VARCHAR(48) NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "refundAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderCancellation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReturnRequest" (
    "id" UUID NOT NULL,
    "suborderId" UUID NOT NULL,
    "orderItemId" UUID,
    "customerId" VARCHAR(64) NOT NULL,
    "quantity" INTEGER NOT NULL,
    "reason" VARCHAR(200) NOT NULL,
    "description" TEXT,
    "evidenceUrls" TEXT[],
    "refundPreference" VARCHAR(40) NOT NULL,
    "requestedAmount" DECIMAL(14,2) NOT NULL,
    "approvedAmount" DECIMAL(14,2),
    "status" "ReturnStatusType" NOT NULL DEFAULT 'REQUESTED',
    "reviewedBy" VARCHAR(64),
    "reviewNote" VARCHAR(500),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ReturnRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Inventory" (
    "id" UUID NOT NULL,
    "vendorId" VARCHAR(64) NOT NULL,
    "storeId" VARCHAR(64) NOT NULL,
    "productId" VARCHAR(64) NOT NULL,
    "variantId" VARCHAR(64) NOT NULL,
    "sku" VARCHAR(80) NOT NULL,
    "stockQty" INTEGER NOT NULL DEFAULT 0,
    "reservedQty" INTEGER NOT NULL DEFAULT 0,
    "lowStockThreshold" INTEGER NOT NULL DEFAULT 5,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Inventory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryReservation" (
    "id" UUID NOT NULL,
    "inventoryId" UUID NOT NULL,
    "orderId" VARCHAR(64) NOT NULL,
    "suborderId" VARCHAR(64),
    "quantity" INTEGER NOT NULL,
    "status" "ReservationStatusType" NOT NULL DEFAULT 'RESERVED',
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "InventoryReservation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryMovement" (
    "id" UUID NOT NULL,
    "inventoryId" UUID NOT NULL,
    "delta" INTEGER NOT NULL,
    "balanceAfter" INTEGER NOT NULL,
    "reservedAfter" INTEGER NOT NULL,
    "movementType" VARCHAR(48) NOT NULL,
    "referenceId" VARCHAR(64),
    "actorId" VARCHAR(64),
    "note" VARCHAR(255),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InventoryMovement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StockAdjustment" (
    "id" UUID NOT NULL,
    "inventoryId" UUID NOT NULL,
    "previousQty" INTEGER NOT NULL,
    "newQty" INTEGER NOT NULL,
    "reason" VARCHAR(255) NOT NULL,
    "adjustedBy" VARCHAR(64) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "StockAdjustment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "customerId" VARCHAR(64) NOT NULL,
    "provider" "PaymentMethodType" NOT NULL,
    "status" "PaymentStatusType" NOT NULL DEFAULT 'PENDING',
    "currency" VARCHAR(8) NOT NULL DEFAULT 'NPR',
    "amount" DECIMAL(14,2) NOT NULL,
    "refundedAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "providerRef" VARCHAR(128),
    "idempotencyKey" VARCHAR(128) NOT NULL,
    "verifiedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentAttempt" (
    "id" UUID NOT NULL,
    "paymentId" UUID NOT NULL,
    "attemptNumber" INTEGER NOT NULL,
    "provider" "PaymentMethodType" NOT NULL,
    "status" "PaymentStatusType" NOT NULL,
    "requestPayload" JSONB,
    "responsePayload" JSONB,
    "errorMessage" VARCHAR(500),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentAttempt_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentWebhook" (
    "id" UUID NOT NULL,
    "paymentId" UUID,
    "provider" "PaymentMethodType" NOT NULL,
    "eventKey" VARCHAR(150) NOT NULL,
    "signatureValid" BOOLEAN NOT NULL DEFAULT false,
    "payload" JSONB NOT NULL,
    "processed" BOOLEAN NOT NULL DEFAULT false,
    "processedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentWebhook_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentRefund" (
    "id" UUID NOT NULL,
    "paymentId" UUID NOT NULL,
    "suborderId" VARCHAR(64),
    "amount" DECIMAL(14,2) NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "status" "PaymentStatusType" NOT NULL DEFAULT 'REFUND_PENDING',
    "providerRef" VARCHAR(128),
    "approvedBy" VARCHAR(64) NOT NULL,
    "idempotencyKey" VARCHAR(128) NOT NULL,
    "processedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentRefund_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentTransaction" (
    "id" UUID NOT NULL,
    "paymentId" UUID NOT NULL,
    "txType" VARCHAR(40) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "currency" VARCHAR(8) NOT NULL DEFAULT 'NPR',
    "providerTxId" VARCHAR(128),
    "metadataJson" JSONB,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PaymentTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommissionConfig" (
    "id" UUID NOT NULL,
    "scopeType" VARCHAR(32) NOT NULL,
    "scopeId" VARCHAR(64),
    "commissionType" VARCHAR(24) NOT NULL,
    "rateValue" DECIMAL(10,4) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "updatedBy" VARCHAR(64) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "CommissionConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VendorWallet" (
    "id" UUID NOT NULL,
    "vendorId" VARCHAR(64) NOT NULL,
    "currency" VARCHAR(8) NOT NULL DEFAULT 'NPR',
    "pendingBalance" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "availableBalance" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "reservedBalance" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "withdrawnBalance" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VendorWallet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VendorLedgerEntry" (
    "id" UUID NOT NULL,
    "walletId" UUID NOT NULL,
    "direction" "LedgerDirection" NOT NULL,
    "bucket" VARCHAR(32) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "balanceAfter" DECIMAL(14,2) NOT NULL,
    "entryType" VARCHAR(48) NOT NULL,
    "referenceId" VARCHAR(128) NOT NULL,
    "idempotencyKey" VARCHAR(150) NOT NULL,
    "description" VARCHAR(500) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VendorLedgerEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VendorSettlement" (
    "id" UUID NOT NULL,
    "walletId" UUID NOT NULL,
    "suborderId" UUID NOT NULL,
    "grossAmount" DECIMAL(14,2) NOT NULL,
    "commissionAmount" DECIMAL(14,2) NOT NULL,
    "gatewayFeeAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "refundAdjAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "netAmount" DECIMAL(14,2) NOT NULL,
    "ruleSnapshotJson" JSONB NOT NULL,
    "status" VARCHAR(32) NOT NULL,
    "releasedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VendorSettlement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VendorWithdrawal" (
    "id" UUID NOT NULL,
    "walletId" UUID NOT NULL,
    "vendorId" VARCHAR(64) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "status" "WithdrawalStatusType" NOT NULL DEFAULT 'REQUESTED',
    "bankSnapshotJson" JSONB NOT NULL,
    "reviewedBy" VARCHAR(64),
    "rejectionReason" VARCHAR(500),
    "idempotencyKey" VARCHAR(128) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "VendorWithdrawal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "VendorPayout" (
    "id" UUID NOT NULL,
    "withdrawalId" UUID NOT NULL,
    "payoutRef" VARCHAR(128) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "status" VARCHAR(32) NOT NULL,
    "paidAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "VendorPayout_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliveryFareRule" (
    "id" UUID NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "baseEarning" DECIMAL(14,2) NOT NULL,
    "minGuaranteedEarning" DECIMAL(14,2) NOT NULL,
    "pickupAllowance" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "completionIncentive" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "waitingPerMinRate" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "multiOrderBonus" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "dayStartTime" VARCHAR(10) NOT NULL DEFAULT '06:00',
    "dayEndTime" VARCHAR(10) NOT NULL DEFAULT '21:00',
    "nightStartTime" VARCHAR(10) NOT NULL DEFAULT '21:00',
    "nightEndTime" VARCHAR(10) NOT NULL DEFAULT '06:00',
    "nightBonus" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "nightMultiplier" DECIMAL(6,3) NOT NULL DEFAULT 1,
    "weekendBonus" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "holidayBonus" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "peakHourBonus" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "distanceSlabsJson" JSONB NOT NULL,
    "createdBy" VARCHAR(64) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "DeliveryFareRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliveryWallet" (
    "id" UUID NOT NULL,
    "partnerId" VARCHAR(64) NOT NULL,
    "currency" VARCHAR(8) NOT NULL DEFAULT 'NPR',
    "totalEarnings" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "pendingEarnings" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "availableBalance" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "paidBalance" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "bonusEarnings" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeliveryWallet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliveryEarning" (
    "id" UUID NOT NULL,
    "walletId" UUID NOT NULL,
    "partnerId" VARCHAR(64) NOT NULL,
    "deliveryId" VARCHAR(64) NOT NULL,
    "suborderId" VARCHAR(64) NOT NULL,
    "distanceKm" DECIMAL(8,3) NOT NULL,
    "baseAmount" DECIMAL(14,2) NOT NULL,
    "distanceAmount" DECIMAL(14,2) NOT NULL,
    "bonusAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "adjustmentAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "totalEarning" DECIMAL(14,2) NOT NULL,
    "isNightShift" BOOLEAN NOT NULL DEFAULT false,
    "ruleSnapshotJson" JSONB NOT NULL,
    "adjustmentReason" VARCHAR(500),
    "payoutCycleId" UUID,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeliveryEarning_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliveryLedgerEntry" (
    "id" UUID NOT NULL,
    "walletId" UUID NOT NULL,
    "direction" "LedgerDirection" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "balanceAfter" DECIMAL(14,2) NOT NULL,
    "entryType" VARCHAR(48) NOT NULL,
    "referenceId" VARCHAR(128) NOT NULL,
    "idempotencyKey" VARCHAR(150) NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeliveryLedgerEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayoutCycle" (
    "id" UUID NOT NULL,
    "cycleType" "PayoutCycleType" NOT NULL,
    "periodStart" TIMESTAMPTZ(6) NOT NULL,
    "periodEnd" TIMESTAMPTZ(6) NOT NULL,
    "scheduledDate" TIMESTAMPTZ(6) NOT NULL,
    "status" VARCHAR(32) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PayoutCycle_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliveryWithdrawal" (
    "id" UUID NOT NULL,
    "walletId" UUID NOT NULL,
    "partnerId" VARCHAR(64) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "status" "WithdrawalStatusType" NOT NULL DEFAULT 'REQUESTED',
    "reviewedBy" VARCHAR(64),
    "rejectionReason" VARCHAR(500),
    "idempotencyKey" VARCHAR(128) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "DeliveryWithdrawal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliveryPayout" (
    "id" UUID NOT NULL,
    "withdrawalId" UUID,
    "payoutCycleId" UUID,
    "partnerId" VARCHAR(64) NOT NULL,
    "payoutRef" VARCHAR(128) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "taxDeduction" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "netPaid" DECIMAL(14,2) NOT NULL,
    "status" VARCHAR(32) NOT NULL,
    "paidAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeliveryPayout_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CodReconciliation" (
    "id" UUID NOT NULL,
    "suborderId" UUID NOT NULL,
    "partnerId" VARCHAR(64) NOT NULL,
    "expectedAmount" DECIMAL(14,2) NOT NULL,
    "collectedAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "settledAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "status" VARCHAR(32) NOT NULL,
    "collectedAt" TIMESTAMPTZ(6),
    "settledAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CodReconciliation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TransactionalOutbox" (
    "id" UUID NOT NULL,
    "eventId" VARCHAR(64) NOT NULL,
    "aggregateType" VARCHAR(64) NOT NULL,
    "aggregateId" VARCHAR(64) NOT NULL,
    "eventName" VARCHAR(128) NOT NULL,
    "payload" JSONB NOT NULL,
    "published" BOOLEAN NOT NULL DEFAULT false,
    "retryCount" INTEGER NOT NULL DEFAULT 0,
    "publishedAt" TIMESTAMPTZ(6),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TransactionalOutbox_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "IdempotencyRecord" (
    "id" UUID NOT NULL,
    "scope" VARCHAR(64) NOT NULL,
    "key" VARCHAR(150) NOT NULL,
    "requestHash" VARCHAR(128) NOT NULL,
    "responseJson" JSONB,
    "expiresAt" TIMESTAMPTZ(6) NOT NULL,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IdempotencyRecord_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditRecord" (
    "id" UUID NOT NULL,
    "service" VARCHAR(64) NOT NULL,
    "actorId" VARCHAR(64) NOT NULL,
    "actorRole" VARCHAR(48) NOT NULL,
    "action" VARCHAR(128) NOT NULL,
    "entityType" VARCHAR(64) NOT NULL,
    "entityId" VARCHAR(64) NOT NULL,
    "beforeJson" JSONB,
    "afterJson" JSONB,
    "ipAddress" VARCHAR(64),
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditRecord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Order_orderNumber_key" ON "Order"("orderNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Order_idempotencyKey_key" ON "Order"("idempotencyKey");

-- CreateIndex
CREATE INDEX "Order_customerId_createdAt_idx" ON "Order"("customerId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "Order_status_createdAt_idx" ON "Order"("status", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryAddressSnapshot_orderId_key" ON "DeliveryAddressSnapshot"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "VendorSuborder_suborderNumber_key" ON "VendorSuborder"("suborderNumber");

-- CreateIndex
CREATE INDEX "VendorSuborder_orderId_idx" ON "VendorSuborder"("orderId");

-- CreateIndex
CREATE INDEX "VendorSuborder_vendorId_status_createdAt_idx" ON "VendorSuborder"("vendorId", "status", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "VendorSuborder_storeId_status_idx" ON "VendorSuborder"("storeId", "status");

-- CreateIndex
CREATE INDEX "OrderItem_suborderId_idx" ON "OrderItem"("suborderId");

-- CreateIndex
CREATE INDEX "OrderItem_productId_variantId_idx" ON "OrderItem"("productId", "variantId");

-- CreateIndex
CREATE INDEX "OrderStatusHistory_suborderId_createdAt_idx" ON "OrderStatusHistory"("suborderId", "createdAt");

-- CreateIndex
CREATE INDEX "OrderCancellation_orderId_idx" ON "OrderCancellation"("orderId");

-- CreateIndex
CREATE INDEX "ReturnRequest_suborderId_status_idx" ON "ReturnRequest"("suborderId", "status");

-- CreateIndex
CREATE INDEX "ReturnRequest_customerId_idx" ON "ReturnRequest"("customerId");

-- CreateIndex
CREATE INDEX "Inventory_vendorId_storeId_idx" ON "Inventory"("vendorId", "storeId");

-- CreateIndex
CREATE INDEX "Inventory_productId_idx" ON "Inventory"("productId");

-- CreateIndex
CREATE UNIQUE INDEX "Inventory_storeId_variantId_key" ON "Inventory"("storeId", "variantId");

-- CreateIndex
CREATE INDEX "InventoryReservation_orderId_status_idx" ON "InventoryReservation"("orderId", "status");

-- CreateIndex
CREATE INDEX "InventoryReservation_status_expiresAt_idx" ON "InventoryReservation"("status", "expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "InventoryReservation_inventoryId_orderId_key" ON "InventoryReservation"("inventoryId", "orderId");

-- CreateIndex
CREATE INDEX "InventoryMovement_inventoryId_createdAt_idx" ON "InventoryMovement"("inventoryId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "StockAdjustment_inventoryId_createdAt_idx" ON "StockAdjustment"("inventoryId", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "Payment_providerRef_key" ON "Payment"("providerRef");

-- CreateIndex
CREATE UNIQUE INDEX "Payment_idempotencyKey_key" ON "Payment"("idempotencyKey");

-- CreateIndex
CREATE INDEX "Payment_orderId_idx" ON "Payment"("orderId");

-- CreateIndex
CREATE INDEX "Payment_customerId_createdAt_idx" ON "Payment"("customerId", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "PaymentAttempt_paymentId_attemptNumber_key" ON "PaymentAttempt"("paymentId", "attemptNumber");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentWebhook_eventKey_key" ON "PaymentWebhook"("eventKey");

-- CreateIndex
CREATE INDEX "PaymentWebhook_provider_createdAt_idx" ON "PaymentWebhook"("provider", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "PaymentRefund_idempotencyKey_key" ON "PaymentRefund"("idempotencyKey");

-- CreateIndex
CREATE INDEX "PaymentRefund_paymentId_idx" ON "PaymentRefund"("paymentId");

-- CreateIndex
CREATE INDEX "PaymentTransaction_paymentId_createdAt_idx" ON "PaymentTransaction"("paymentId", "createdAt");

-- CreateIndex
CREATE INDEX "CommissionConfig_scopeType_scopeId_isActive_idx" ON "CommissionConfig"("scopeType", "scopeId", "isActive");

-- CreateIndex
CREATE UNIQUE INDEX "VendorWallet_vendorId_key" ON "VendorWallet"("vendorId");

-- CreateIndex
CREATE UNIQUE INDEX "VendorLedgerEntry_idempotencyKey_key" ON "VendorLedgerEntry"("idempotencyKey");

-- CreateIndex
CREATE INDEX "VendorLedgerEntry_walletId_createdAt_idx" ON "VendorLedgerEntry"("walletId", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "VendorSettlement_suborderId_key" ON "VendorSettlement"("suborderId");

-- CreateIndex
CREATE UNIQUE INDEX "VendorWithdrawal_idempotencyKey_key" ON "VendorWithdrawal"("idempotencyKey");

-- CreateIndex
CREATE INDEX "VendorWithdrawal_vendorId_status_idx" ON "VendorWithdrawal"("vendorId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "VendorPayout_withdrawalId_key" ON "VendorPayout"("withdrawalId");

-- CreateIndex
CREATE UNIQUE INDEX "VendorPayout_payoutRef_key" ON "VendorPayout"("payoutRef");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryWallet_partnerId_key" ON "DeliveryWallet"("partnerId");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryEarning_deliveryId_key" ON "DeliveryEarning"("deliveryId");

-- CreateIndex
CREATE INDEX "DeliveryEarning_partnerId_createdAt_idx" ON "DeliveryEarning"("partnerId", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryLedgerEntry_idempotencyKey_key" ON "DeliveryLedgerEntry"("idempotencyKey");

-- CreateIndex
CREATE INDEX "DeliveryLedgerEntry_walletId_createdAt_idx" ON "DeliveryLedgerEntry"("walletId", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "PayoutCycle_cycleType_periodStart_periodEnd_key" ON "PayoutCycle"("cycleType", "periodStart", "periodEnd");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryWithdrawal_idempotencyKey_key" ON "DeliveryWithdrawal"("idempotencyKey");

-- CreateIndex
CREATE INDEX "DeliveryWithdrawal_partnerId_status_idx" ON "DeliveryWithdrawal"("partnerId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryPayout_withdrawalId_key" ON "DeliveryPayout"("withdrawalId");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryPayout_payoutRef_key" ON "DeliveryPayout"("payoutRef");

-- CreateIndex
CREATE INDEX "DeliveryPayout_partnerId_createdAt_idx" ON "DeliveryPayout"("partnerId", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "CodReconciliation_suborderId_key" ON "CodReconciliation"("suborderId");

-- CreateIndex
CREATE INDEX "CodReconciliation_partnerId_status_idx" ON "CodReconciliation"("partnerId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "TransactionalOutbox_eventId_key" ON "TransactionalOutbox"("eventId");

-- CreateIndex
CREATE INDEX "TransactionalOutbox_published_createdAt_idx" ON "TransactionalOutbox"("published", "createdAt");

-- CreateIndex
CREATE INDEX "IdempotencyRecord_expiresAt_idx" ON "IdempotencyRecord"("expiresAt");

-- CreateIndex
CREATE UNIQUE INDEX "IdempotencyRecord_scope_key_key" ON "IdempotencyRecord"("scope", "key");

-- CreateIndex
CREATE INDEX "AuditRecord_service_entityType_entityId_idx" ON "AuditRecord"("service", "entityType", "entityId");

-- CreateIndex
CREATE INDEX "AuditRecord_actorId_createdAt_idx" ON "AuditRecord"("actorId", "createdAt" DESC);

-- AddForeignKey
ALTER TABLE "DeliveryAddressSnapshot" ADD CONSTRAINT "DeliveryAddressSnapshot_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VendorSuborder" ADD CONSTRAINT "VendorSuborder_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderItem" ADD CONSTRAINT "OrderItem_suborderId_fkey" FOREIGN KEY ("suborderId") REFERENCES "VendorSuborder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderStatusHistory" ADD CONSTRAINT "OrderStatusHistory_suborderId_fkey" FOREIGN KEY ("suborderId") REFERENCES "VendorSuborder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderCancellation" ADD CONSTRAINT "OrderCancellation_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderCancellation" ADD CONSTRAINT "OrderCancellation_suborderId_fkey" FOREIGN KEY ("suborderId") REFERENCES "VendorSuborder"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReturnRequest" ADD CONSTRAINT "ReturnRequest_suborderId_fkey" FOREIGN KEY ("suborderId") REFERENCES "VendorSuborder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReturnRequest" ADD CONSTRAINT "ReturnRequest_orderItemId_fkey" FOREIGN KEY ("orderItemId") REFERENCES "OrderItem"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryReservation" ADD CONSTRAINT "InventoryReservation_inventoryId_fkey" FOREIGN KEY ("inventoryId") REFERENCES "Inventory"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryMovement" ADD CONSTRAINT "InventoryMovement_inventoryId_fkey" FOREIGN KEY ("inventoryId") REFERENCES "Inventory"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StockAdjustment" ADD CONSTRAINT "StockAdjustment_inventoryId_fkey" FOREIGN KEY ("inventoryId") REFERENCES "Inventory"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentAttempt" ADD CONSTRAINT "PaymentAttempt_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentWebhook" ADD CONSTRAINT "PaymentWebhook_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentRefund" ADD CONSTRAINT "PaymentRefund_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentTransaction" ADD CONSTRAINT "PaymentTransaction_paymentId_fkey" FOREIGN KEY ("paymentId") REFERENCES "Payment"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VendorLedgerEntry" ADD CONSTRAINT "VendorLedgerEntry_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "VendorWallet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VendorSettlement" ADD CONSTRAINT "VendorSettlement_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "VendorWallet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VendorSettlement" ADD CONSTRAINT "VendorSettlement_suborderId_fkey" FOREIGN KEY ("suborderId") REFERENCES "VendorSuborder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VendorWithdrawal" ADD CONSTRAINT "VendorWithdrawal_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "VendorWallet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "VendorPayout" ADD CONSTRAINT "VendorPayout_withdrawalId_fkey" FOREIGN KEY ("withdrawalId") REFERENCES "VendorWithdrawal"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryEarning" ADD CONSTRAINT "DeliveryEarning_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "DeliveryWallet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryEarning" ADD CONSTRAINT "DeliveryEarning_payoutCycleId_fkey" FOREIGN KEY ("payoutCycleId") REFERENCES "PayoutCycle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryLedgerEntry" ADD CONSTRAINT "DeliveryLedgerEntry_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "DeliveryWallet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryWithdrawal" ADD CONSTRAINT "DeliveryWithdrawal_walletId_fkey" FOREIGN KEY ("walletId") REFERENCES "DeliveryWallet"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryPayout" ADD CONSTRAINT "DeliveryPayout_withdrawalId_fkey" FOREIGN KEY ("withdrawalId") REFERENCES "DeliveryWithdrawal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryPayout" ADD CONSTRAINT "DeliveryPayout_payoutCycleId_fkey" FOREIGN KEY ("payoutCycleId") REFERENCES "PayoutCycle"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CodReconciliation" ADD CONSTRAINT "CodReconciliation_suborderId_fkey" FOREIGN KEY ("suborderId") REFERENCES "VendorSuborder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

