import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateTripSplitPaise,
  extractRazorpayBaseFeeAndGst,
} from './financial-calculator';
import { tripSnapshotService } from './trip-snapshot.service';

describe('Phase A9: Razorpay Fee & GST Double-Deduction Fix', () => {
  it('1. extracts fee 1180, tax 180 => baseFee 1000, feeGst 180', () => {
    const res = extractRazorpayBaseFeeAndGst(1180, 180);
    assert.deepEqual(res, { baseFeePaise: 1000, feeGstPaise: 180 });
  });

  it('2. platformGross 20000 - baseFee 1000 - feeGst 180 => net 18820 (driver/owner unchanged)', () => {
    const extracted = extractRazorpayBaseFeeAndGst(1180, 180)!;
    const calc = calculateTripSplitPaise({
      grossFarePaise: 100000,
      appSharePct: 20,
      driverSharePct: 40,
      ownerSharePct: 40,
      razorpayFeePaise: extracted.baseFeePaise,
      razorpayFeeGstPaise: extracted.feeGstPaise,
    });
    assert.equal(calc.driverSharePaise, 40000);
    assert.equal(calc.ownerSharePaise, 40000);
    assert.equal(calc.platformGrossSharePaise, 20000);
    assert.equal(calc.platformNetRevenuePaise, 18820);
    assert.equal(calc.reconciliationStatus, 'RECONCILED');
  });

  it('3. rejects fee < tax safely', () => {
    assert.equal(extractRazorpayBaseFeeAndGst(100, 180), null);
  });

  it('4. rejects negative, fractional, and unsafe integer values', () => {
    assert.equal(extractRazorpayBaseFeeAndGst(-100, 0), null);
    assert.equal(extractRazorpayBaseFeeAndGst(1180, -10), null);
    assert.equal(extractRazorpayBaseFeeAndGst(1180.5, 180), null);
    assert.equal(extractRazorpayBaseFeeAndGst(Number.MAX_SAFE_INTEGER + 1, 180), null);
  });

  it('5. missing fee/tax returns null and keeps PENDING_RECONCILIATION', () => {
    assert.equal(extractRazorpayBaseFeeAndGst(null, 180), null);
    assert.equal(extractRazorpayBaseFeeAndGst(1180, undefined), null);
    const calc = calculateTripSplitPaise({
      grossFarePaise: 100000,
      appSharePct: 20,
      driverSharePct: 80,
      ownerSharePct: 0,
      razorpayFeePaise: null,
      razorpayFeeGstPaise: null,
    });
    assert.equal(calc.platformNetRevenuePaise, null);
    assert.equal(calc.reconciliationStatus, 'PENDING_RECONCILIATION');
  });

  it('6. duplicate reconcileGatewayFee call on RECONCILED snapshot does not overwrite', async () => {
    let updateCalled = false;
    const fakeTx: any = {
      tripFinancialSnapshot: {
        findUnique: async () => ({
          rideId: 'ride-1',
          platformGrossSharePaise: 20000,
          razorpayFeePaise: 1000,
          razorpayFeeGstPaise: 180,
          platformNetRevenuePaise: 18820,
          reconciliationStatus: 'RECONCILED',
        }),
        update: async () => {
          updateCalled = true;
          return null;
        },
      },
    };

    const res = await tripSnapshotService.reconcileGatewayFee(
      { rideId: 'ride-1', razorpayFeePaise: 1000, razorpayFeeGstPaise: 180 },
      fakeTx
    );
    assert.equal(updateCalled, false);
    assert.equal(res?.platformNetRevenuePaise, 18820);
  });
});
