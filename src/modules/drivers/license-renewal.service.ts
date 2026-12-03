import { prisma } from '../../config/prisma';

export function isLicenseExpiredDate(rawExpiry?: string | null): boolean {
  const cleaned = (rawExpiry ?? '').trim();
  if (!cleaned) return false;

  let expiryDate: Date | null = null;
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})/.exec(cleaned);
  if (isoMatch) {
    expiryDate = new Date(Number(isoMatch[1]), Number(isoMatch[2]) - 1, Number(isoMatch[3]));
  } else if (cleaned.includes('/')) {
    const parts = cleaned.split('/');
    if (parts.length === 3) {
      const d = Number(parts[0]);
      const m = Number(parts[1]);
      const y = Number(parts[2]);
      if (Number.isInteger(d) && Number.isInteger(m) && Number.isInteger(y)) {
        expiryDate = new Date(y, m - 1, d);
      }
    }
  }
  if (!expiryDate || Number.isNaN(expiryDate.getTime())) return false;

  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const expDay = new Date(expiryDate.getFullYear(), expiryDate.getMonth(), expiryDate.getDate());
  return expDay < today;
}

export function isValidUploadedDocUrl(url?: string | null): boolean {
  const cleaned = (url ?? '').trim();
  if (!cleaned) return false;
  return cleaned.startsWith('https://') || cleaned.startsWith('http://') || cleaned.startsWith('/uploads/');
}

export class LicenseRenewalService {
  async submitRenewal(
    userId: string,
    input: { licenseFront: string; licenseBack: string; licenseExpiry: string }
  ) {
    if (!isValidUploadedDocUrl(input.licenseFront) || !isValidUploadedDocUrl(input.licenseBack)) {
      throw Object.assign(new Error('Valid licenseFront and licenseBack URLs are required'), {
        statusCode: 400,
      });
    }
    if (!input.licenseExpiry?.trim() || isLicenseExpiredDate(input.licenseExpiry)) {
      throw Object.assign(new Error('New licenseExpiry must be a valid future/current date'), {
        statusCode: 400,
      });
    }

    const driver = await prisma.driverProfile.findUnique({ where: { userId } });
    if (!driver) {
      throw Object.assign(new Error('Driver profile not found'), { statusCode: 404 });
    }
    if (driver.licenseRenewalStatus === 'PENDING') {
      throw Object.assign(new Error('A license renewal request is already pending review'), {
        statusCode: 409,
      });
    }

    return prisma.driverProfile.update({
      where: { id: driver.id },
      data: {
        pendingLicenseFront: input.licenseFront.trim(),
        pendingLicenseBack: input.licenseBack.trim(),
        pendingLicenseExpiry: input.licenseExpiry.trim(),
        licenseRenewalStatus: 'PENDING',
        licenseRejectionReason: null,
        licenseSubmittedAt: new Date(),
      },
      select: {
        id: true,
        approvalStatus: true,
        licenseRenewalStatus: true,
        pendingLicenseExpiry: true,
        licenseSubmittedAt: true,
      },
    });
  }

  async reviewRenewal(
    driverId: string,
    input: { action: 'APPROVE' | 'REJECT'; rejectionReason?: string }
  ) {
    if (input.action === 'REJECT' && !input.rejectionReason?.trim()) {
      throw Object.assign(new Error('rejectionReason is required when rejecting license renewal'), {
        statusCode: 400,
      });
    }

    return prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "DriverProfile" WHERE "id" = ${driverId} FOR UPDATE`;
      const driver = await tx.driverProfile.findUnique({ where: { id: driverId } });
      if (!driver) {
        throw Object.assign(new Error('Driver profile not found'), { statusCode: 404 });
      }
      if (driver.licenseRenewalStatus !== 'PENDING') {
        throw Object.assign(new Error('No pending license renewal to review'), { statusCode: 409 });
      }
      if (!driver.pendingLicenseFront || !driver.pendingLicenseBack || !driver.pendingLicenseExpiry) {
        throw Object.assign(new Error('Pending license renewal data is incomplete'), { statusCode: 400 });
      }

      if (input.action === 'APPROVE') {
        return tx.driverProfile.update({
          where: { id: driverId },
          data: {
            licenseFront: driver.pendingLicenseFront,
            licenseBack: driver.pendingLicenseBack,
            licenseExpiry: driver.pendingLicenseExpiry,
            licenseRenewalStatus: 'APPROVED',
            pendingLicenseFront: null,
            pendingLicenseBack: null,
            pendingLicenseExpiry: null,
            licenseRejectionReason: null,
          },
        });
      }

      return tx.driverProfile.update({
        where: { id: driverId },
        data: {
          licenseRenewalStatus: 'REJECTED',
          licenseRejectionReason: input.rejectionReason!.trim(),
        },
      });
    });
  }
}

export const licenseRenewalService = new LicenseRenewalService();
