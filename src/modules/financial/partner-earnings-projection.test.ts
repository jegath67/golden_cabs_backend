import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { projectPartnerTripBreakdown } from './partner-earnings-projection';

describe('Partner Earnings Projection (Phase A4.2)', () => {
  const rides = [
    {
      id: 'ride-rental',
      bookingCode: 'GC-R1',
      driverId: 'driver-1',
      vehicle: { ownerId: 'owner-1' },
    },
    {
      id: 'ride-own',
      bookingCode: 'GC-O1',
      driverId: 'own-1',
      vehicle: { ownerId: 'own-1' },
    },
  ];

  const snapshots = [
    {
      rideId: 'ride-rental',
      grossFarePaise: 100000,
      driverSharePaise: 40000,
      ownerSharePaise: 40000,
      reconciliationStatus: 'PENDING_RECONCILIATION',
    },
    {
      rideId: 'ride-own',
      grossFarePaise: 50000,
      driverSharePaise: 40000,
      ownerSharePaise: 0,
      reconciliationStatus: 'RECONCILED',
    },
  ];

  it('1. Rental driver sees driver share only', () => {
    const res = projectPartnerTripBreakdown({
      partnerProfileId: 'driver-1',
      rides,
      snapshots,
    });
    assert.equal(res.length, 1);
    assert.equal(res[0].role, 'DRIVER');
    assert.equal(res[0].driverSharePaise, 40000);
    assert.equal(res[0].ownerSharePaise, 0);
    assert.equal(res[0].partnerTotalSharePaise, 40000);
  });

  it('2. Rental owner sees owner share only', () => {
    const res = projectPartnerTripBreakdown({
      partnerProfileId: 'owner-1',
      rides,
      snapshots,
    });
    assert.equal(res.length, 1);
    assert.equal(res[0].role, 'OWNER');
    assert.equal(res[0].driverSharePaise, 0);
    assert.equal(res[0].ownerSharePaise, 40000);
    assert.equal(res[0].partnerTotalSharePaise, 40000);
  });

  it('3. Unrelated partner sees neither', () => {
    const res = projectPartnerTripBreakdown({
      partnerProfileId: 'stranger-99',
      rides,
      snapshots,
    });
    assert.equal(res.length, 0);
  });

  it('4. Own vehicle does not duplicate earnings', () => {
    const res = projectPartnerTripBreakdown({
      partnerProfileId: 'own-1',
      rides,
      snapshots,
    });
    assert.equal(res.length, 1);
    assert.equal(res[0].role, 'DRIVER_AND_OWNER');
    assert.equal(res[0].partnerTotalSharePaise, 40000);
  });
});
