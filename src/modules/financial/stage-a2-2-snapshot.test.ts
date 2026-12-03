import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ridesService } from '../rides/rides.service';

function createMockTx(options?: {
  existingSettlement?: boolean;
  existingSnapshot?: boolean;
  failSnapshot?: boolean;
  personaType?: 'DRIVE_ONLY' | 'OWN_VEHICLE' | 'RENTAL';
}) {
  const state = {
    wallet: { id: 'wallet-1', driverId: 'driver-1', balance: 1000, lifetimeEarnings: 5000 },
    walletUpdates: [] as any[],
    walletTxs: [] as any[],
    snapshots: [] as any[],
    queries: [] as string[],
  };

  const tx: any = {
    $queryRaw: async (strings: TemplateStringsArray, ..._args: any[]) => {
      const sql = strings.join('?');
      state.queries.push(sql);
      if (sql.includes('FROM "Wallet"')) {
        return [state.wallet];
      }
      return [];
    },
    wallet: {
      findUnique: async () => state.wallet,
      create: async ({ data }: any) => ({ id: 'wallet-1', ...data }),
      update: async ({ data }: any) => {
        state.walletUpdates.push(data);
        state.wallet = { ...state.wallet, ...data };
        return state.wallet;
      },
    },
    walletTransaction: {
      findFirst: async () => (options?.existingSettlement ? { id: 'tx-existing' } : null),
      create: async ({ data }: any) => {
        state.walletTxs.push(data);
        return { id: 'tx-new', ...data };
      },
    },
    tripFinancialSnapshot: {
      findUnique: async () => (options?.existingSnapshot ? { id: 'snap-existing' } : null),
      create: async ({ data }: any) => {
        if (options?.failSnapshot) {
          throw new Error('Snapshot DB failure');
        }
        state.snapshots.push(data);
        return { id: 'snap-new', ...data };
      },
    },
    driverProfile: {
      findUnique: async () => ({ personaType: options?.personaType ?? 'DRIVE_ONLY' }),
    },
    ride: {
      findUnique: async () => ({ completedAt: new Date(), vehicle: { ownerId: null } }),
    },
  };

  return { tx, state };
}

describe('Stage A2.2 Snapshot Integration in settleCompletedRideWalletInTx', () => {
  it('1. settles CASH completed ride and creates PENDING_RECONCILIATION snapshot', async () => {
    const { tx, state } = createMockTx({ personaType: 'DRIVE_ONLY' });
    const res = await ridesService.settleCompletedRideWalletInTx(tx, {
      rideId: 'ride-1',
      bookingCode: 'GC-101',
      driverId: 'driver-1',
      paymentMethod: 'CASH',
      paymentStatus: 'PENDING',
      customerPayable: 500,
      companyCommission: 100,
      driverNetEarnings: 400,
      appliedCommissionPercent: 20,
    });

    assert.equal(res.settled, true);
    assert.equal(res.type, 'COMMISSION');
    assert.equal(state.snapshots.length, 1);
    assert.equal(state.snapshots[0].grossFarePaise, 50000);
    assert.equal(state.snapshots[0].platformGrossSharePaise, 10000);
    assert.equal(state.snapshots[0].driverSharePaise, 40000);
    assert.equal(state.snapshots[0].ownerSharePaise, 0);
    assert.equal(state.snapshots[0].reconciliationStatus, 'PENDING_RECONCILIATION');
    assert.equal(state.walletTxs.length, 1);
    assert.equal(state.walletTxs[0].type, 'COMMISSION');
  });

  it('2. settles already-PAID online ride and creates snapshot', async () => {
    const { tx, state } = createMockTx({ personaType: 'RENTAL' });
    const res = await ridesService.settleCompletedRideWalletInTx(tx, {
      rideId: 'ride-2',
      bookingCode: 'GC-102',
      driverId: 'driver-1',
      paymentMethod: 'UPI',
      paymentStatus: 'PAID',
      customerPayable: 1000,
      companyCommission: 200,
      driverNetEarnings: 800,
      appliedCommissionPercent: 20,
    });

    assert.equal(res.settled, true);
    assert.equal(res.type, 'EARNING');
    assert.equal(state.snapshots.length, 1);
    assert.equal(state.snapshots[0].personaType, 'RENTAL');
    assert.equal(state.snapshots[0].grossFarePaise, 100000);
    assert.equal(state.walletTxs.length, 1);
    assert.equal(state.walletTxs[0].type, 'EARNING');
  });

  it('3. defers unpaid online ride without creating snapshot or wallet credit', async () => {
    const { tx, state } = createMockTx();
    const res = await ridesService.settleCompletedRideWalletInTx(tx, {
      rideId: 'ride-3',
      bookingCode: 'GC-103',
      driverId: 'driver-1',
      paymentMethod: 'UPI',
      paymentStatus: 'PENDING',
      customerPayable: 500,
      companyCommission: 100,
      driverNetEarnings: 400,
      appliedCommissionPercent: 20,
    });

    assert.equal(res.settled, false);
    assert.equal(state.snapshots.length, 0);
    assert.equal(state.walletTxs.length, 0);
  });

  it('4. prevents duplicate settlement when snapshot already exists', async () => {
    const { tx, state } = createMockTx({ existingSnapshot: true });
    const res = await ridesService.settleCompletedRideWalletInTx(tx, {
      rideId: 'ride-4',
      bookingCode: 'GC-104',
      driverId: 'driver-1',
      paymentMethod: 'UPI',
      paymentStatus: 'PAID',
      customerPayable: 500,
      companyCommission: 100,
      driverNetEarnings: 400,
      appliedCommissionPercent: 20,
    });

    assert.equal(res.settled, false);
    assert.equal(state.snapshots.length, 0);
    assert.equal(state.walletTxs.length, 0);
  });

  it('5. propagates snapshot creation failure so transaction rolls back', async () => {
    const { tx, state } = createMockTx({ failSnapshot: true });
    await assert.rejects(
      () =>
        ridesService.settleCompletedRideWalletInTx(tx, {
          rideId: 'ride-5',
          bookingCode: 'GC-105',
          driverId: 'driver-1',
          paymentMethod: 'CASH',
          paymentStatus: 'PENDING',
          customerPayable: 500,
          companyCommission: 100,
          driverNetEarnings: 400,
          appliedCommissionPercent: 20,
        }),
      /Snapshot DB failure/
    );
    assert.equal(state.walletTxs.length, 0);
  });
});
