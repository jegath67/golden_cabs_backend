-- AlterTable
ALTER TABLE "DriverProfile"
ADD COLUMN "licenseRenewalStatus" "ApprovalStatus",
ADD COLUMN "pendingLicenseExpiry" TEXT,
ADD COLUMN "pendingLicenseFront" TEXT,
ADD COLUMN "pendingLicenseBack" TEXT,
ADD COLUMN "licenseRejectionReason" TEXT,
ADD COLUMN "licenseSubmittedAt" TIMESTAMP(3);
