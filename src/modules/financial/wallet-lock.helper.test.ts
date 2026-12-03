import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { lockWalletsInOrder, sortWalletIdsForLocking } from './wallet-lock.helper';

describe('Wallet Lock Helper (Stage A2.1)', () => {
  it('deduplicates and sorts wallet IDs lexicographically', () => {
    const sorted = sortWalletIdsForLocking(['w-z', 'w-a', null, 'w-m', 'w-a', undefined, '  ']);
    assert.deepEqual(sorted, ['w-a', 'w-m', 'w-z']);
  });

  it('locks wallets in deterministic lexicographical order regardless of input order', async () => {
    const lockedOrder: string[] = [];
    const fakeTx = {
      $queryRaw: async (_strings: TemplateStringsArray, walletId: string) => {
        lockedOrder.push(walletId);
        return [{ id: walletId, balance: 100 }];
      },
    };

    const result = await lockWalletsInOrder(fakeTx, ['wallet-2', 'wallet-1', 'wallet-2']);
    assert.deepEqual(lockedOrder, ['wallet-1', 'wallet-2']);
    assert.equal(result.size, 2);
    assert.equal(result.get('wallet-1')?.id, 'wallet-1');
    assert.equal(result.get('wallet-2')?.id, 'wallet-2');
  });

  it('handles empty wallet ID list safely', async () => {
    const fakeTx = {
      $queryRaw: async () => {
        throw new Error('Should not query for empty list');
      },
    };
    const result = await lockWalletsInOrder(fakeTx, [null, undefined, '']);
    assert.equal(result.size, 0);
  });
});
