-- CreateEnum
CREATE TYPE "ReconciliationStatus" AS ENUM ('PENDING_RECONCILIATION', 'RECONCILED');

-- AlterTable
ALTER TABLE "PaymentTransaction"
ADD COLUMN "gatewayFeeGstPaise" INTEGER,
ADD COLUMN "gatewayFeePaise" INTEGER,
ADD COLUMN "settledAmountPaise" INTEGER,
ADD COLUMN "settledAt" TIMESTAMP(3),
ADD COLUMN "settlementId" TEXT;

-- CreateTable
CREATE TABLE "PersonaRevenueSplit" (
    "id" TEXT NOT NULL,
    "personaType" "DriverPersona" NOT NULL,
    "appSharePct" DOUBLE PRECISION NOT NULL,
    "driverSharePct" DOUBLE PRECISION NOT NULL,
    "ownerSharePct" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "effectiveFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PersonaRevenueSplit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TripFinancialSnapshot" (
    "id" TEXT NOT NULL,
    "rideId" TEXT NOT NULL,
    "personaType" "DriverPersona",
    "grossFarePaise" INTEGER NOT NULL,
    "rideGstPaise" INTEGER NOT NULL DEFAULT 0,
    "platformGstPaise" INTEGER NOT NULL DEFAULT 0,
    "platformGrossSharePaise" INTEGER NOT NULL,
    "driverSharePaise" INTEGER NOT NULL,
    "ownerSharePaise" INTEGER NOT NULL DEFAULT 0,
    "razorpayFeePaise" INTEGER,
    "razorpayFeeGstPaise" INTEGER,
    "platformNetRevenuePaise" INTEGER,
    "reconciliationStatus" "ReconciliationStatus" NOT NULL DEFAULT 'PENDING_RECONCILIATION',
    "settlementId" TEXT,
    "settledAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TripFinancialSnapshot_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PersonaRevenueSplit_personaType_isActive_effectiveFrom_idx"
ON "PersonaRevenueSplit"("personaType", "isActive", "effectiveFrom");

-- CreateIndex
CREATE UNIQUE INDEX "TripFinancialSnapshot_rideId_key"
ON "TripFinancialSnapshot"("rideId");

-- CreateIndex
CREATE INDEX "TripFinancialSnapshot_reconciliationStatus_createdAt_idx"
ON "TripFinancialSnapshot"("reconciliationStatus", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "WalletTransaction_walletId_referenceRideId_type_key"
ON "WalletTransaction"("walletId", "referenceRideId", "type");
