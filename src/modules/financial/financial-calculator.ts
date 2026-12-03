export type ReconciliationStatusType = 'PENDING_RECONCILIATION' | 'RECONCILED';

export interface SplitPercentagesInput {
  appSharePct: number;
  driverSharePct: number;
  ownerSharePct: number;
}

export interface TripSplitCalculationInput extends SplitPercentagesInput {
  grossFarePaise: number;
  rideGstPaise?: number;
  platformGstPaise?: number;
  razorpayFeePaise?: number | null;
  razorpayFeeGstPaise?: number | null;
}

export interface TripSplitCalculationResult {
  grossFarePaise: number;
  rideGstPaise: number;
  platformGstPaise: number;
  platformGrossSharePaise: number;
  driverSharePaise: number;
  ownerSharePaise: number;
  razorpayFeePaise: number | null;
  razorpayFeeGstPaise: number | null;
  platformNetRevenuePaise: number | null;
  reconciliationStatus: ReconciliationStatusType;
}

/**
 * Validates that percentages are non-negative finite numbers totaling 100%.
 */
export function validateSplitPercentages(input: SplitPercentagesInput): void {
  const { appSharePct, driverSharePct, ownerSharePct } = input;
  const values = [appSharePct, driverSharePct, ownerSharePct];
  for (const val of values) {
    if (!Number.isFinite(val) || val < 0 || val > 100) {
      throw new Error(`Invalid split percentage: ${val}. Must be between 0 and 100.`);
    }
  }
  const total = appSharePct + driverSharePct + ownerSharePct;
  if (Math.abs(total - 100) > 1e-6) {
    throw new Error(`Split percentages must total exactly 100%. Received: ${total}%`);
  }
}

/**
 * Pure integer-paise trip revenue split calculator.
 * Ensures driverSharePaise + ownerSharePaise + platformGrossSharePaise === grossFarePaise.
 * Gateway fee & fee GST are borne 100% by the platform and never reduce driver/owner shares.
 */
export function calculateTripSplitPaise(
  input: TripSplitCalculationInput
): TripSplitCalculationResult {
  const {
    grossFarePaise,
    appSharePct,
    driverSharePct,
    ownerSharePct,
    rideGstPaise = 0,
    platformGstPaise = 0,
    razorpayFeePaise = null,
    razorpayFeeGstPaise = null,
  } = input;

  const MAX_SAFE_FARE_PAISE = Math.floor(Number.MAX_SAFE_INTEGER / 100);
  if (!Number.isSafeInteger(grossFarePaise) || grossFarePaise < 0 || grossFarePaise > MAX_SAFE_FARE_PAISE) {
    throw new Error(`Invalid grossFarePaise: ${grossFarePaise}. Must be a safe non-negative integer.`);
  }
  if (!Number.isSafeInteger(rideGstPaise) || rideGstPaise < 0) {
    throw new Error(`Invalid rideGstPaise: ${rideGstPaise}.`);
  }
  if (!Number.isSafeInteger(platformGstPaise) || platformGstPaise < 0) {
    throw new Error(`Invalid platformGstPaise: ${platformGstPaise}.`);
  }

  validateSplitPercentages({ appSharePct, driverSharePct, ownerSharePct });

  const driverSharePaise = Math.round((grossFarePaise * driverSharePct) / 100);
  const ownerSharePaise = Math.round((grossFarePaise * ownerSharePct) / 100);
  // Remainder assigned to platformGrossSharePaise so total === grossFarePaise deterministically
  const platformGrossSharePaise = grossFarePaise - driverSharePaise - ownerSharePaise;

  if (
    !Number.isSafeInteger(driverSharePaise) ||
    !Number.isSafeInteger(ownerSharePaise) ||
    !Number.isSafeInteger(platformGrossSharePaise)
  ) {
    throw new Error('Paise allocation overflow.');
  }

  const hasGatewayFee =
    razorpayFeePaise !== null &&
    razorpayFeeGstPaise !== null &&
    Number.isSafeInteger(razorpayFeePaise) &&
    Number.isSafeInteger(razorpayFeeGstPaise) &&
    razorpayFeePaise >= 0 &&
    razorpayFeeGstPaise >= 0;

  const platformNetRevenuePaise = hasGatewayFee
    ? platformGrossSharePaise - razorpayFeePaise! - razorpayFeeGstPaise!
    : null;

  return {
    grossFarePaise,
    rideGstPaise,
    platformGstPaise,
    platformGrossSharePaise,
    driverSharePaise,
    ownerSharePaise,
    razorpayFeePaise: hasGatewayFee ? razorpayFeePaise : null,
    razorpayFeeGstPaise: hasGatewayFee ? razorpayFeeGstPaise : null,
    platformNetRevenuePaise,
    reconciliationStatus: hasGatewayFee ? 'RECONCILED' : 'PENDING_RECONCILIATION',
  };
}

/**
 * Extracts base processing fee and fee GST from Razorpay's `fee` (total) and `tax` (GST portion).
 * Returns null if missing, non-integer, negative, unsafe, or if fee < tax.
 */
export function extractRazorpayBaseFeeAndGst(
  rawFee: unknown,
  rawTax: unknown
): { baseFeePaise: number; feeGstPaise: number } | null {
  if (rawFee === undefined || rawFee === null || rawTax === undefined || rawTax === null) {
    return null;
  }
  const totalFee = typeof rawFee === 'number' ? rawFee : Number(rawFee);
  const feeGst = typeof rawTax === 'number' ? rawTax : Number(rawTax);

  if (
    !Number.isSafeInteger(totalFee) ||
    !Number.isSafeInteger(feeGst) ||
    totalFee < 0 ||
    feeGst < 0 ||
    totalFee < feeGst
  ) {
    return null;
  }

  return {
    baseFeePaise: totalFee - feeGst,
    feeGstPaise: feeGst,
  };
}
