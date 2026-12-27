-- CreateEnum
CREATE TYPE "DeliveryDepositRefundStatusType" AS ENUM ('NOT_ELIGIBLE', 'REFUND_PENDING', 'REFUND_PROCESSING', 'REFUND_COMPLETED', 'REFUND_FAILED', 'MANUAL_REFUND_REQUIRED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "DeliveryDepositTxType" ADD VALUE 'REFUND_PROCESSING';
ALTER TYPE "DeliveryDepositTxType" ADD VALUE 'REFUND_FAILED';

-- AlterTable
ALTER TABLE "DeliveryDepositRefundRequest" ADD COLUMN     "completedBy" VARCHAR(64),
ADD COLUMN     "failureReason" VARCHAR(500),
ADD COLUMN     "gatewayRefundRef" VARCHAR(128),
ADD COLUMN     "gatewayResponseJson" JSONB,
ADD COLUMN     "idempotencyKey" VARCHAR(150),
ADD COLUMN     "initiatedAt" TIMESTAMPTZ(6),
ADD COLUMN     "initiatedBy" VARCHAR(64),
ADD COLUMN     "lastRetryAt" TIMESTAMPTZ(6),
ADD COLUMN     "liabilityDetailsJson" JSONB,
ADD COLUMN     "manualAccountDetails" VARCHAR(255),
ADD COLUMN     "manualEvidenceUrl" VARCHAR(500),
ADD COLUMN     "manualPaymentMethod" VARCHAR(48),
ADD COLUMN     "originalPaymentAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
ADD COLUMN     "originalPaymentGateway" VARCHAR(40),
ADD COLUMN     "originalPaymentLedgerId" UUID,
ADD COLUMN     "originalPaymentStatus" VARCHAR(40),
ADD COLUMN     "originalPaymentTxId" VARCHAR(128),
ADD COLUMN     "outstandingLiabilityAmount" DECIMAL(14,2) NOT NULL DEFAULT 0,
ADD COLUMN     "refundChannel" VARCHAR(40),
ADD COLUMN     "refundCode" VARCHAR(40),
ADD COLUMN     "refundGateway" VARCHAR(40),
ADD COLUMN     "refundTriggerType" VARCHAR(40) NOT NULL DEFAULT 'PARTNER_REQUESTED',
ADD COLUMN     "rejectionRecordId" UUID,
ADD COLUMN     "retryCount" INTEGER NOT NULL DEFAULT 0,
ALTER COLUMN "status" SET DEFAULT 'REFUND_PENDING',
ALTER COLUMN "status" SET DATA TYPE VARCHAR(40);

-- CreateTable
CREATE TABLE "DeliveryRiderRejection" (
    "id" UUID NOT NULL,
    "partnerId" VARCHAR(64) NOT NULL,
    "userId" VARCHAR(64) NOT NULL,
    "applicationId" VARCHAR(64),
    "riderName" VARCHAR(150),
    "riderPhone" VARCHAR(32),
    "vehicleType" VARCHAR(40),
    "rejectionCategory" VARCHAR(64) NOT NULL,
    "rejectionReason" TEXT NOT NULL,
    "rejectedBy" VARCHAR(64) NOT NULL,
    "rejectedByRole" VARCHAR(48),
    "rejectedAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "idempotencyKey" VARCHAR(150) NOT NULL,
    "depositAccountId" UUID,
    "depositVerificationJson" JSONB NOT NULL,
    "refundCreated" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeliveryRiderRejection_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliveryDepositRefundAuditLog" (
    "id" UUID NOT NULL,
    "refundRequestId" UUID NOT NULL,
    "partnerId" VARCHAR(64) NOT NULL,
    "action" VARCHAR(64) NOT NULL,
    "fromStatus" VARCHAR(40),
    "toStatus" VARCHAR(40),
    "actorId" VARCHAR(64) NOT NULL,
    "actorRole" VARCHAR(48),
    "notes" VARCHAR(500),
    "metadataJson" JSONB,
    "createdAt" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeliveryDepositRefundAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryRiderRejection_idempotencyKey_key" ON "DeliveryRiderRejection"("idempotencyKey");

-- CreateIndex
CREATE INDEX "DeliveryRiderRejection_partnerId_rejectedAt_idx" ON "DeliveryRiderRejection"("partnerId", "rejectedAt" DESC);

-- CreateIndex
CREATE INDEX "DeliveryRiderRejection_rejectionCategory_idx" ON "DeliveryRiderRejection"("rejectionCategory");

-- CreateIndex
CREATE INDEX "DeliveryDepositRefundAuditLog_refundRequestId_createdAt_idx" ON "DeliveryDepositRefundAuditLog"("refundRequestId", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "DeliveryDepositRefundAuditLog_partnerId_createdAt_idx" ON "DeliveryDepositRefundAuditLog"("partnerId", "createdAt" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryDepositRefundRequest_refundCode_key" ON "DeliveryDepositRefundRequest"("refundCode");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryDepositRefundRequest_idempotencyKey_key" ON "DeliveryDepositRefundRequest"("idempotencyKey");

-- CreateIndex
CREATE INDEX "DeliveryDepositRefundRequest_status_createdAt_idx" ON "DeliveryDepositRefundRequest"("status", "createdAt" DESC);

-- CreateIndex
CREATE INDEX "DeliveryDepositRefundRequest_originalPaymentTxId_idx" ON "DeliveryDepositRefundRequest"("originalPaymentTxId");

-- AddForeignKey
ALTER TABLE "DeliveryDepositRefundRequest" ADD CONSTRAINT "DeliveryDepositRefundRequest_rejectionRecordId_fkey" FOREIGN KEY ("rejectionRecordId") REFERENCES "DeliveryRiderRejection"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryDepositRefundRequest" ADD CONSTRAINT "DeliveryDepositRefundRequest_originalPaymentLedgerId_fkey" FOREIGN KEY ("originalPaymentLedgerId") REFERENCES "DeliverySecurityDepositLedger"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryDepositRefundAuditLog" ADD CONSTRAINT "DeliveryDepositRefundAuditLog_refundRequestId_fkey" FOREIGN KEY ("refundRequestId") REFERENCES "DeliveryDepositRefundRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

