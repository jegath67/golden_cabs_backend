/**
 * Returns unique, lexicographically sorted wallet IDs for deadlock-free locking.
 */
export function sortWalletIdsForLocking(walletIds: Array<string | null | undefined>): string[] {
  const unique = new Set<string>();
  for (const id of walletIds) {
    if (typeof id === 'string' && id.trim().length > 0) {
      unique.add(id.trim());
    }
  }
  return Array.from(unique).sort((a, b) => a.localeCompare(b));
}

/**
 * Locks Wallet rows in deterministic lexicographical ID order inside an active Prisma transaction.
 */
export async function lockWalletsInOrder(
  tx: any,
  walletIds: Array<string | null | undefined>
): Promise<Map<string, any>> {
  const sortedIds = sortWalletIdsForLocking(walletIds);
  const lockedMap = new Map<string, any>();

  for (const walletId of sortedIds) {
    const rows = await tx.$queryRaw<any[]>`
      SELECT * FROM "Wallet" WHERE "id" = ${walletId} FOR UPDATE
    `;
    if (rows && rows[0]) {
      lockedMap.set(walletId, rows[0]);
    }
  }

  return lockedMap;
}
