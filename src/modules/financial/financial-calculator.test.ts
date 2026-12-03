import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateTripSplitPaise,
  validateSplitPercentages,
} from './financial-calculator';

describe('Financial Calculator (Integer-Paise)', () => {
  it('validates that percentages total exactly 100%', () => {
    assert.doesNotThrow(() =>
      validateSplitPercentages({ appSharePct: 20, driverSharePct: 80, ownerSharePct: 0 })
    );
    assert.throws(
      () => validateSplitPercentages({ appSharePct: 20, driverSharePct: 70, ownerSharePct: 0 }),
      /total exactly 100%/
    );
    assert.throws(
      () => validateSplitPercentages({ appSharePct: -5, driverSharePct: 105, ownerSharePct: 0 }),
      /Invalid split percentage/
    );
  });

  it('calculates deterministic integer-paise shares with remainder to platform', () => {
    const res = calculateTripSplitPaise({
      grossFarePaise: 1001, // 10.01 INR
      appSharePct: 20,
      driverSharePct: 40,
      ownerSharePct: 40,
    });
    assert.equal(res.driverSharePaise + res.ownerSharePaise + res.platformGrossSharePaise, 1001);
    assert.equal(res.razorpayFeePaise, null);
    assert.equal(res.razorpayFeeGstPaise, null);
    assert.equal(res.platformNetRevenuePaise, null);
    assert.equal(res.reconciliationStatus, 'PENDING_RECONCILIATION');
  });

  it('computes platformNetRevenuePaise only when actual fee and fee GST are provided', () => {
    const res = calculateTripSplitPaise({
      grossFarePaise: 100000, // 1000 INR
      appSharePct: 20,
      driverSharePct: 40,
      ownerSharePct: 40,
      razorpayFeePaise: 2000,
      razorpayFeeGstPaise: 360,
    });
    assert.equal(res.driverSharePaise, 40000);
    assert.equal(res.ownerSharePaise, 40000);
    assert.equal(res.platformGrossSharePaise, 20000);
    assert.equal(res.platformNetRevenuePaise, 17640);
    assert.equal(res.reconciliationStatus, 'RECONCILED');
  });

  it('handles zero amount and rejects negative amounts', () => {
    const zero = calculateTripSplitPaise({
      grossFarePaise: 0,
      appSharePct: 20,
      driverSharePct: 80,
      ownerSharePct: 0,
    });
    assert.equal(zero.platformGrossSharePaise, 0);
    assert.equal(zero.driverSharePaise, 0);

    assert.throws(
      () =>
        calculateTripSplitPaise({
          grossFarePaise: -100,
          appSharePct: 20,
          driverSharePct: 80,
          ownerSharePct: 0,
        }),
      /Invalid grossFarePaise/
    );
  });
});
