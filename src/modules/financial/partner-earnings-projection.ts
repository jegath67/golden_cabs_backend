export interface PartnerTripProjectionInput {
  partnerProfileId: string;
  rides: Array<{
    id: string;
    bookingCode?: string | null;
    driverId?: string | null;
    vehicle?: { ownerId?: string | null } | null;
  }>;
  snapshots: Array<{
    rideId: string;
    grossFarePaise: number;
    driverSharePaise: number;
    ownerSharePaise: number;
    reconciliationStatus: string;
  }>;
}

export interface PartnerTripBreakdownItem {
  rideId: string;
  bookingCode: string | null;
  role: 'DRIVER' | 'OWNER' | 'DRIVER_AND_OWNER';
  grossFarePaise: number;
  driverSharePaise: number;
  ownerSharePaise: number;
  partnerTotalSharePaise: number;
  reconciliationStatus: string;
}

/**
 * Projects TripFinancialSnapshot records strictly for the authenticated partner.
 * - Driver sees driverSharePaise only.
 * - Vehicle owner sees ownerSharePaise only.
 * - OWN_VEHICLE (driver === owner) produces one combined row without duplication.
 * - Unrelated partner rides are excluded.
 */
export function projectPartnerTripBreakdown(
  input: PartnerTripProjectionInput
): PartnerTripBreakdownItem[] {
  const { partnerProfileId, rides, snapshots } = input;
  const snapshotByRide = new Map(snapshots.map((s) => [s.rideId, s]));
  const seenRideIds = new Set<string>();
  const result: PartnerTripBreakdownItem[] = [];

  for (const ride of rides) {
    if (seenRideIds.has(ride.id)) continue;
    const isDriver = ride.driverId === partnerProfileId;
    const isOwner = ride.vehicle?.ownerId === partnerProfileId;
    if (!isDriver && !isOwner) continue;

    const snap = snapshotByRide.get(ride.id);
    if (!snap) continue;

    seenRideIds.add(ride.id);
    const driverSharePaise = isDriver ? snap.driverSharePaise : 0;
    const ownerSharePaise = isOwner ? snap.ownerSharePaise : 0;

    result.push({
      rideId: ride.id,
      bookingCode: ride.bookingCode ?? null,
      role: isDriver && isOwner ? 'DRIVER_AND_OWNER' : isDriver ? 'DRIVER' : 'OWNER',
      grossFarePaise: snap.grossFarePaise,
      driverSharePaise,
      ownerSharePaise,
      partnerTotalSharePaise: driverSharePaise + ownerSharePaise,
      reconciliationStatus: snap.reconciliationStatus,
    });
  }

  return result;
}
