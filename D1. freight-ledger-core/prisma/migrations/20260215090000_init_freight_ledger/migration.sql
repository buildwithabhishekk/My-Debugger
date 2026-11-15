-- CreateEnum
CREATE TYPE "AccountStatus" AS ENUM ('ACTIVE', 'ON_HOLD', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "VoucherStatus" AS ENUM ('PENDING_AUDIT', 'APPROVED', 'DISPUTED', 'SETTLED', 'VOIDED');

-- CreateEnum
CREATE TYPE "ChargeCategory" AS ENUM ('LINEHAUL', 'FUEL_SURCHARGE', 'DEMURRAGE', 'DETENTION', 'PORT_CONGESTION', 'CHASSIS_SPLIT');

-- CreateEnum
CREATE TYPE "BatchStatus" AS ENUM ('PROCESSING', 'COMPLETED', 'PARTIAL_FAILURE', 'FAILED');

-- CreateTable
CREATE TABLE "carrier_accounts" (
    "id" UUID NOT NULL,
    "scac_code" VARCHAR(12) NOT NULL,
    "legal_name" VARCHAR(160) NOT NULL,
    "status" "AccountStatus" NOT NULL DEFAULT 'ACTIVE',
    "credit_limit_cents" INTEGER NOT NULL,
    "settled_total_cents" INTEGER NOT NULL DEFAULT 0,
    "operating_region" VARCHAR(32) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "carrier_accounts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "waybill_vouchers" (
    "id" UUID NOT NULL,
    "waybill_number" VARCHAR(48) NOT NULL,
    "carrier_account_id" UUID NOT NULL,
    "vessel_voyage" VARCHAR(64) NOT NULL,
    "origin_port_code" VARCHAR(10) NOT NULL,
    "dest_port_code" VARCHAR(10) NOT NULL,
    "status" "VoucherStatus" NOT NULL DEFAULT 'PENDING_AUDIT',
    "subtotal_cents" INTEGER NOT NULL,
    "approved_cents" INTEGER NOT NULL DEFAULT 0,
    "dispute_hold_reason" VARCHAR(255),
    "reviewer_notes" TEXT,
    "expedited_release" BOOLEAN NOT NULL DEFAULT false,
    "berth_arrival_at" TIMESTAMP(3) NOT NULL,
    "audited_at" TIMESTAMP(3),
    "settled_at" TIMESTAMP(3),
    "settlement_batch_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "waybill_vouchers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "charge_line_items" (
    "id" UUID NOT NULL,
    "voucher_id" UUID NOT NULL,
    "category" "ChargeCategory" NOT NULL,
    "description" VARCHAR(200) NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_rate_cents" INTEGER NOT NULL,
    "total_amount_cents" INTEGER NOT NULL,
    "disputed" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "charge_line_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "settlement_batches" (
    "id" UUID NOT NULL,
    "batch_reference" VARCHAR(64) NOT NULL,
    "carrier_account_id" UUID NOT NULL,
    "status" "BatchStatus" NOT NULL DEFAULT 'PROCESSING',
    "total_payout_cents" INTEGER NOT NULL DEFAULT 0,
    "voucher_count" INTEGER NOT NULL DEFAULT 0,
    "initiated_by" VARCHAR(80) NOT NULL,
    "completed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "settlement_batches_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "carrier_accounts_scac_code_key" ON "carrier_accounts"("scac_code");

-- CreateIndex
CREATE UNIQUE INDEX "waybill_vouchers_waybill_number_key" ON "waybill_vouchers"("waybill_number");

-- CreateIndex
CREATE INDEX "waybill_vouchers_berth_arrival_at_id_idx" ON "waybill_vouchers"("berth_arrival_at", "id");

-- CreateIndex
CREATE INDEX "waybill_vouchers_carrier_account_id_status_idx" ON "waybill_vouchers"("carrier_account_id", "status");

-- CreateIndex
CREATE INDEX "charge_line_items_voucher_id_idx" ON "charge_line_items"("voucher_id");

-- CreateIndex
CREATE UNIQUE INDEX "settlement_batches_batch_reference_key" ON "settlement_batches"("batch_reference");

-- AddForeignKey
ALTER TABLE "waybill_vouchers" ADD CONSTRAINT "waybill_vouchers_carrier_account_id_fkey" FOREIGN KEY ("carrier_account_id") REFERENCES "carrier_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "waybill_vouchers" ADD CONSTRAINT "waybill_vouchers_settlement_batch_id_fkey" FOREIGN KEY ("settlement_batch_id") REFERENCES "settlement_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "charge_line_items" ADD CONSTRAINT "charge_line_items_voucher_id_fkey" FOREIGN KEY ("voucher_id") REFERENCES "waybill_vouchers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "settlement_batches" ADD CONSTRAINT "settlement_batches_carrier_account_id_fkey" FOREIGN KEY ("carrier_account_id") REFERENCES "carrier_accounts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
