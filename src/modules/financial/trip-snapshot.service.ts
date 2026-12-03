import { prisma } from '../../config/prisma';
import { DriverPersona } from '../../generated/prisma/enums';
import { calculateTripSplitPaise, TripSplitCalculationInput } from './financial-calculator';

export interface CreateTripSnapshotInput extends TripSplitCalculationInput {
  rideId: string;
  personaType?: DriverPersona | null;
  settlementId?: string | null;
  settledAt?: Date | null;
}

export class TripSnapshotService {
  /**
   * Creates an immutable TripFinancialSnapshot inside an optional Prisma transaction.
   * Enforces 1:1 rideId uniqueness.
   */
  async createSnapshot(input: CreateTripSnapshotInput, tx?: any) {
    const db = tx ?? prisma;
    const calc = calculateTripSplitPaise(input);

    return db.tripFinancialSnapshot.create({
      data: {
        rideId: input.rideId,
        personaType: input.personaType ?? null,
        grossFarePaise: calc.grossFarePaise,
        rideGstPaise: calc.rideGstPaise,
        platformGstPaise: calc.platformGstPaise,
        platformGrossSharePaise: calc.platformGrossSharePaise,
        driverSharePaise: calc.driverSharePaise,
        ownerSharePaise: calc.ownerSharePaise,
        razorpayFeePaise: calc.razorpayFeePaise,
        razorpayFeeGstPaise: calc.razorpayFeeGstPaise,
        platformNetRevenuePaise: calc.platformNetRevenuePaise,
        reconciliationStatus: calc.reconciliationStatus,
        settlementId: input.settlementId ?? null,
        settledAt: input.settledAt ?? null,
      },
    });
  }

  async getByRideId(rideId: string) {
    return prisma.tripFinancialSnapshot.findUnique({
      where: { rideId },
    });
  }

  /**
   * Records actual Razorpay gateway fee & fee GST on a PENDING_RECONCILIATION snapshot.
   * Never estimates missing fee data; idempotent if already RECONCILED.
   */
  async reconcileGatewayFee(
    params: {
      rideId: string;
      razorpayFeePaise: number;
      razorpayFeeGstPaise: number;
      settlementId?: string | null;
      settledAt?: Date | null;
    },
    tx?: any
  ) {
    const db = tx ?? prisma;
    const { rideId, razorpayFeePaise, razorpayFeeGstPaise, settlementId, settledAt } = params;
    if (
      !Number.isSafeInteger(razorpayFeePaise) ||
      razorpayFeePaise < 0 ||
      !Number.isSafeInteger(razorpayFeeGstPaise) ||
      razorpayFeeGstPaise < 0
    ) {
      return null;
    }

    const existing = await db.tripFinancialSnapshot.findUnique({ where: { rideId } });
    if (!existing || existing.reconciliationStatus === 'RECONCILED') {
      return existing;
    }

    const platformNetRevenuePaise =
      existing.platformGrossSharePaise - razorpayFeePaise - razorpayFeeGstPaise;

    return db.tripFinancialSnapshot.update({
      where: { rideId },
      data: {
        razorpayFeePaise,
        razorpayFeeGstPaise,
        platformNetRevenuePaise,
        reconciliationStatus: 'RECONCILED',
        settlementId: settlementId ?? existing.settlementId,
        settledAt: settledAt ?? new Date(),
      },
    });
  }
}

export const tripSnapshotService = new TripSnapshotService();
