import { prisma } from '../../config/prisma';
import { notificationsService } from '../notifications/notifications.service';

/**
 * Calculates end of the current day in IST (23:59:59.999 IST) as a UTC Date object.
 * Completely immune to local server timezone settings.
 */
export function calculateISTEndOfDay(now = new Date()): Date {
  const istDateStr = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(now);
  return new Date(`${istDateStr}T23:59:59.999+05:30`);
}

export class VehiclesService {
  async getAllVehicles(filters?: {
    category?: 'BUDGET' | 'PREMIUM' | 'LUXURY';
    type?: 'SEDAN' | 'SUV' | 'HATCHBACK' | 'LUXURY' | 'AUTO';
    status?: 'PENDING' | 'VERIFIED' | 'REJECTED' | 'MAINTENANCE';
    hubId?: string;
    ownerId?: string;
    assignedVehicleId?: string;
    unassignedOnly?: boolean;
  }) {
    const ownershipConditions: any[] = [];
    if (filters?.ownerId) {
      ownershipConditions.push({ ownerId: filters.ownerId });
    }
    if (filters?.assignedVehicleId) {
      ownershipConditions.push({ id: filters.assignedVehicleId });
    }

    return prisma.vehicle.findMany({
      where: {
        ...(filters?.category ? { category: filters.category } : {}),
        ...(filters?.type ? { vehicleType: filters.type } : {}),
        ...(filters?.status ? { status: filters.status } : {}),
        ...(filters?.hubId ? { assignedHubId: filters.hubId } : {}),
        ...(ownershipConditions.length > 1
          ? { OR: ownershipConditions }
          : ownershipConditions.length === 1
          ? ownershipConditions[0]
          : {}),
        ...(filters?.unassignedOnly ? { assignedDriver: null } : {}),
      },
      include: {
        assignedHub: true,
        assignedDriver: {
          include: {
            user: { select: { name: true, phone: true } },
          },
        },
        owner: {
          include: {
            user: { select: { name: true, phone: true } },
          },
        },
        photos: { orderBy: { createdAt: 'asc' } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async getVehicleById(id: string) {
    return prisma.vehicle.findUnique({
      where: { id },
      include: {
        assignedHub: true,
        assignedDriver: {
          include: {
            user: { select: { name: true, phone: true } },
          },
        },
        owner: {
          include: {
            user: { select: { name: true, phone: true } },
          },
        },
        photos: { orderBy: { createdAt: 'asc' } },
      },
    });
  }

  async createVehicle(data: {
    vehicleNumber: string;
    brand: string;
    model: string;
    year: number;
    vehicleType?: 'SEDAN' | 'SUV' | 'HATCHBACK' | 'LUXURY' | 'AUTO';
    category?: 'BUDGET' | 'PREMIUM' | 'LUXURY';
    fuelType?: 'PETROL' | 'DIESEL' | 'ELECTRIC' | 'CNG';
    gearType?: 'MANUAL' | 'AUTOMATIC';
    seatCapacity?: number;
    pricePerKm?: number;
    basePrice?: number;
    rcNumber?: string;
    rcExpiry?: string;
    rcFront?: string;
    rcBack?: string;
    insuranceNumber?: string;
    insuranceExpiry?: string;
    insuranceDoc?: string;
    ownerId?: string;
    assignedHubId?: string;
    photos?: string[];
    vehiclePhoto?: string;
  }) {
    const photoUrls = Array.from(
      new Set([
        ...(data.photos || []),
        ...(data.vehiclePhoto ? [data.vehiclePhoto] : []),
      ])
    ).filter((p): p is string => typeof p === 'string' && p.trim().length > 0);

    const created = await prisma.vehicle.create({
      data: {
        vehicleNumber: data.vehicleNumber.toUpperCase().trim(),
        brand: data.brand,
        model: data.model,
        year: data.year,
        vehicleType: data.vehicleType || 'SEDAN',
        category: data.category || 'BUDGET',
        fuelType: data.fuelType || 'PETROL',
        gearType: data.gearType || 'MANUAL',
        seatCapacity: data.seatCapacity || 4,
        pricePerKm: data.pricePerKm || 14.0,
        basePrice: data.basePrice || 0.0,
        rcNumber: data.rcNumber,
        rcExpiry: data.rcExpiry,
        rcFront: data.rcFront,
        rcBack: data.rcBack,
        insuranceNumber: data.insuranceNumber,
        insuranceExpiry: data.insuranceExpiry,
        insuranceDoc: data.insuranceDoc,
        ownerId: data.ownerId,
        assignedHubId: data.assignedHubId,
        ...(photoUrls.length > 0
          ? {
              photos: {
                create: photoUrls.map((url, i) => ({
                  photoUrl: url,
                  tag: i === 0 ? 'front' : 'extra',
                })),
              },
            }
          : {}),
      },
      include: {
        photos: { orderBy: { createdAt: 'asc' } },
        assignedHub: true,
        owner: { select: { userId: true, approvalStatus: true, user: { select: { name: true, phone: true } } } },
      },
    });

    // Only notify if owner is already approved (existing partner adding extra car).
    // During initial onboarding (approvalStatus !== 'APPROVED'), skip standalone notifications
    // as it will be included in the unified onboarding notification when documents are submitted.
    const isInitialOnboarding = created.owner && created.owner.approvalStatus !== 'APPROVED';

    if (!isInitialOnboarding) {
      // 1. Notify Partner/Owner if ownerId exists
      if (created.owner?.userId) {
        await notificationsService.sendToUser({
          userId: created.owner.userId,
          title: '🚕 Vehicle Submitted for Approval',
          message: `${created.brand} ${created.model} (${created.vehicleNumber}) has been submitted for admin verification.`,
          type: 'vehicle_submitted',
          data: { vehicleId: created.id, vehicleNumber: created.vehicleNumber },
          saveToDb: true,
        }).catch((err) => console.error('Error notifying partner of vehicle submission:', err));
      }

      // 2. Notify Admins
      const ownerName = created.owner?.user?.name || 'Partner';
      await notificationsService.sendToAdmins({
        title: '📋 New Vehicle Added for Verification',
        message: `${ownerName} added ${created.brand} ${created.model} (${created.vehicleNumber}). Pending approval.`,
        type: 'admin_vehicle_verification',
        data: { vehicleId: created.id, vehicleNumber: created.vehicleNumber },
      }).catch((err) => console.error('Error notifying admin of new vehicle:', err));
    }

    return created;
  }

  async updateVehicleStatus(
    id: string,
    status: 'PENDING' | 'VERIFIED' | 'REJECTED' | 'MAINTENANCE',
    rejectionReason?: string,
    category?: 'BUDGET' | 'PREMIUM' | 'LUXURY',
  ) {
    const isDeactivation = status === 'MAINTENANCE' || status === 'REJECTED';
    const validCategory =
      category === 'BUDGET' || category === 'PREMIUM' || category === 'LUXURY'
        ? category
        : undefined;

    const { updated, deactivatedDriverInfo } = await prisma.$transaction(async (tx) => {
      if (isDeactivation) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(202611, 1)`;
      }

      const upd = await tx.vehicle.update({
        where: { id },
        data: {
          status,
          ...(validCategory ? { category: validCategory } : {}),
          ...(isDeactivation ? { isOnline: false } : {}),
        },
        include: {
          owner: { select: { userId: true } },
          assignedDriver: true,
        },
      });

      let driverInfo: { userId: string | null; activeRideBookingCode?: string | null } | null = null;
      if (isDeactivation && upd.assignedDriver) {
        const driverProfile = upd.assignedDriver;
        const activeRide = await tx.ride.findFirst({
          where: {
            driverId: driverProfile.id,
            status: { in: ['SEARCHING', 'ACCEPTED', 'EN_ROUTE', 'ARRIVED', 'ONGOING'] },
          },
          select: { bookingCode: true },
        });

        await tx.driverProfile.update({
          where: { id: driverProfile.id },
          data: { isOnline: false, shiftStatus: 'OFF_SHIFT' },
        });

        driverInfo = {
          userId: driverProfile.userId,
          activeRideBookingCode: activeRide?.bookingCode || null,
        };
      }

      return { updated: upd, deactivatedDriverInfo: driverInfo };
    });

    if (updated.owner?.userId) {
      if (status === 'VERIFIED') {
        await notificationsService.sendToUser({
          userId: updated.owner.userId,
          title: '🎉 Vehicle Approved!',
          message: `Your ${updated.brand} ${updated.model} (${updated.vehicleNumber}) has been verified and approved for fleet operations.`,
          type: 'vehicle_approved',
          data: { vehicleId: updated.id, vehicleNumber: updated.vehicleNumber },
          saveToDb: true,
        }).catch((err) => console.error('Error notifying partner of vehicle verification:', err));
      } else if (status === 'REJECTED') {
        await notificationsService.sendToUser({
          userId: updated.owner.userId,
          title: '❌ Vehicle Verification Rejected',
          message: rejectionReason && rejectionReason.trim().length > 0
            ? `Your ${updated.brand} ${updated.model} (${updated.vehicleNumber}) was rejected by admin: ${rejectionReason}. Please check documents.`
            : `Your ${updated.brand} ${updated.model} (${updated.vehicleNumber}) was rejected by admin. Please check documents.`,
          type: 'vehicle_rejected',
          data: { vehicleId: updated.id, vehicleNumber: updated.vehicleNumber },
          saveToDb: true,
        }).catch((err) => console.error('Error notifying partner of vehicle rejection:', err));
      }
    }

    // Notify deactivated assigned driver
    if (deactivatedDriverInfo?.userId) {
      await notificationsService.sendToUser({
        userId: deactivatedDriverInfo.userId,
        title: '⚠️ Vehicle Deactivated',
        message: deactivatedDriverInfo.activeRideBookingCode
          ? `Your vehicle (${updated.brand} ${updated.model}) has been deactivated by Admin. Safely complete your current trip (${deactivatedDriverInfo.activeRideBookingCode}) then contact support.`
          : `Your vehicle (${updated.brand} ${updated.model}) has been deactivated by Admin. You have been taken offline. Please contact support.`,
        type: 'vehicle_deactivated',
        saveToDb: true,
      }).catch((err) => console.error('Error notifying driver of vehicle deactivation:', err));
    }

    return updated;
  }

  async toggleVehicleAvailability(vehicleId: string, isOnline: boolean) {
    const vehicle = await prisma.vehicle.findUnique({
      where: { id: vehicleId },
    });
    if (!vehicle) {
      throw new Error('Vehicle not found');
    }

    if (isOnline) {
      if (vehicle.status !== 'VERIFIED') {
        throw new Error(
          `Vehicle (${vehicle.model} - ${vehicle.vehicleNumber}) is ${vehicle.status.toLowerCase()}. Only active, verified vehicles can be switched online.`
        );
      }
    }

    if (!isOnline) {
      // Check if vehicle has any active rides
      const activeRide = await prisma.ride.findFirst({
        where: {
          vehicleId: vehicle.id,
          status: { in: ['SEARCHING', 'ACCEPTED', 'EN_ROUTE', 'ARRIVED', 'ONGOING'] },
        },
      });

      if (activeRide) {
        throw new Error(
          `Cannot mark vehicle unavailable while a ride (${activeRide.bookingCode}) is currently in progress`
        );
      }
    }

    return prisma.vehicle.update({
      where: { id: vehicleId },
      data: { isOnline },
    });
  }

  async assignVehicleToDriver(vehicleId: string, driverProfileId: string | null) {
    if (!driverProfileId) {
      // Unassign driver from vehicle
      let previousDriver: any = null;

      const updatedVehicle = await prisma.$transaction(async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(202611, 1)`;

        const found = await tx.vehicle.findUnique({
          where: { id: vehicleId },
          include: {
            assignedDriver: {
              include: { user: true },
            },
          },
        });

        if (!found) {
          throw new Error('Vehicle not found');
        }

        if (found.assignedDriver) {
          previousDriver = found.assignedDriver;
        }

        // Comprehensive unassignment: disconnect any drivers linked via relation or assignedVehicleId
        const linkedDrivers = await tx.driverProfile.findMany({
          where: {
            OR: [
              ...(found.assignedDriver ? [{ id: found.assignedDriver.id }] : []),
              { assignedVehicleId: vehicleId },
            ],
          },
          include: { user: true },
        });

        for (const d of linkedDrivers) {
          if (!previousDriver) previousDriver = d;
          await tx.driverProfile.update({
            where: { id: d.id },
            data: {
              assignedVehicleId: null,
              vehicleAssignedAt: null,
              vehicleExpiresAt: null,
              isOnline: false,
              shiftStatus: 'OFF_SHIFT',
            },
          });
        }

        // Turn vehicle offline upon unassignment
        await tx.vehicle.update({
          where: { id: vehicleId },
          data: { isOnline: false },
        });

        // Return updated vehicle where assignedDriver relation is now cleanly disconnected
        return tx.vehicle.findUnique({
          where: { id: vehicleId },
          include: {
            assignedDriver: {
              include: { user: true },
            },
          },
        });
      });

      if (previousDriver) {
        // Send notification to the driver
        if (previousDriver.userId) {
          await notificationsService.sendToUser({
            userId: previousDriver.userId,
            title: '🚗 Vehicle De-allocated',
            message: `${updatedVehicle?.brand || 'Vehicle'} ${updatedVehicle?.model || ''} (${updatedVehicle?.vehicleNumber || ''}) has been unassigned. Please request a new vehicle from Hub to go online.`,
            type: 'vehicle_unassignment',
            data: {
              vehicleId: updatedVehicle?.id || vehicleId,
              vehicleNumber: updatedVehicle?.vehicleNumber || '',
            },
            saveToDb: true,
          }).catch((err) => console.error('Error notifying driver of unassignment:', err));
        }
      }

      return updatedVehicle;
    }

    // 1. Fetch target driver
    const driver = await prisma.driverProfile.findUnique({
      where: { id: driverProfileId },
      include: {
        user: true,
        assignedVehicle: true,
      },
    });

    if (!driver) {
      throw new Error('Driver profile not found');
    }

    // 2. If driver was previously assigned to a different vehicle, disconnect that old vehicle
    if (driver.assignedVehicleId && driver.assignedVehicleId !== vehicleId) {
      await prisma.vehicle.update({
        where: { id: driver.assignedVehicleId },
        data: {
          assignedDriver: {
            disconnect: true,
          },
        },
      });
    }

    const isDriveOnly = driver.personaType === 'DRIVE_ONLY';
    const assignedAt = new Date();
    const expiresAt = isDriveOnly ? calculateISTEndOfDay(assignedAt) : null;

    const updated = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(202611, 1)`;

      // 2b. If this vehicle was previously assigned to another driver, unassign that driver first
      await tx.driverProfile.updateMany({
        where: { assignedVehicleId: vehicleId, id: { not: driverProfileId } },
        data: {
          assignedVehicleId: null,
          vehicleAssignedAt: null,
          vehicleExpiresAt: null,
          isOnline: false,
          shiftStatus: 'OFF_SHIFT',
        },
      });

      // Connect this vehicle to the driver and record assignment timestamps.
      // Critical Guard: Reset isOnline to false & shiftStatus to OFF_SHIFT so the driver
      // cannot be matched or show as Available until they explicitly go online in the app.
      await tx.driverProfile.update({
        where: { id: driverProfileId },
        data: {
          assignedVehicleId: vehicleId,
          vehicleAssignedAt: isDriveOnly ? assignedAt : null,
          vehicleExpiresAt: expiresAt,
          isOnline: false,
          shiftStatus: 'OFF_SHIFT',
        },
      });

      // 3. Connect this vehicle to the driver
      return tx.vehicle.update({
        where: { id: vehicleId },
        data: {
          isOnline: false,
          assignedDriver: {
            connect: { id: driverProfileId },
          },
        },
        include: {
          assignedDriver: {
            include: {
              user: { select: { id: true, name: true, phone: true } },
            },
          },
        },
      });
    });

    // 4. Mark any pending VehicleRequest for this driver as ASSIGNED
    await prisma.$executeRawUnsafe(
      `UPDATE "VehicleRequest" SET "status" = 'ASSIGNED', "assignedVehicleId" = $1, "updatedAt" = NOW() WHERE "driverProfileId" = $2 AND "status" = 'PENDING'`,
      vehicleId,
      driverProfileId
    ).catch((err) => console.error('Error updating VehicleRequest status:', err));

    // Also update any Notification data status for this driver in PostgreSQL
    await prisma.$executeRawUnsafe(
      `UPDATE "Notification"
       SET "data" = jsonb_set(COALESCE("data"::jsonb, '{}'::jsonb), '{status}', '"ASSIGNED"')
       WHERE ("data"->>'driverId' = $1 OR "data"->>'driver_id' = $1)
         AND ("type" IN ('admin_vehicle_request', 'vehicle_request'))`,
      driverProfileId
    ).catch((err) => console.error('Error updating Notification data status for driver:', err));

    // 5. Send push notification & in-app inbox notification to the driver
    if (driver.userId) {
      await notificationsService.sendToUser({
        userId: driver.userId,
        title: '🚗 Vehicle Assigned!',
        message: `${updated.brand} ${updated.model} (${updated.vehicleNumber}) has been allocated to you. You can now go online.`,
        type: 'vehicle_assignment',
        data: {
          vehicleId: updated.id,
          vehicleNumber: updated.vehicleNumber,
          vehicleName: `${updated.brand} ${updated.model}`,
        },
        saveToDb: true,
      }).catch((err) => console.error('Error notifying driver of assignment:', err));
    }

    return updated;
  }

  /**
   * Evaluates if a driver's vehicle allocation has expired.
   * Safety Rules:
   * 1. ONLY applies to DRIVE_ONLY drivers.
   * 2. OWN_VEHICLE / RENTAL drivers NEVER expire.
   * 3. Vehicles owned by the driver are NEVER expired.
   * 4. Timezone-independent UTC comparison against vehicleExpiresAt.
   * 5. Fallback for legacy assignments where vehicleExpiresAt is null:
   *    Compares allocation date / driver.updatedAt against today's IST start-of-day.
   */
  isAllocationExpired(driver: {
    personaType: string;
    assignedVehicleId: string | null;
    vehicleExpiresAt?: Date | null;
    vehicleAssignedAt?: Date | null;
    updatedAt?: Date;
    assignedVehicle?: { ownerId?: string | null } | null;
  }): boolean {
    if (driver.personaType !== 'DRIVE_ONLY' || !driver.assignedVehicleId) {
      return false;
    }

    if (driver.assignedVehicle?.ownerId && driver.assignedVehicle.ownerId === (driver as any).id) {
      return false;
    }

    const now = new Date();

    if (driver.vehicleExpiresAt) {
      return now.getTime() > new Date(driver.vehicleExpiresAt).getTime();
    }

    // Fallback for legacy records without explicit vehicleExpiresAt:
    const istTodayStr = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
    const istStartOfToday = new Date(`${istTodayStr}T00:00:00.000+05:30`);

    const refDate = driver.vehicleAssignedAt || driver.updatedAt || new Date(0);
    return new Date(refDate).getTime() < istStartOfToday.getTime();
  }

  /**
   * Check and auto-expire a single driver's vehicle allocation if expired and no active ride exists.
   * Layer 1 (On-login/profile fetch), Layer 3 (shift start/API), and Post-Trip completion use this.
   */
  async checkAndExpireDriverVehicle(
    driverProfileId: string,
    options?: { reason?: string; force?: boolean }
  ): Promise<{ expired: boolean; unassigned: boolean; reason?: string }> {
    const driver = await prisma.driverProfile.findUnique({
      where: { id: driverProfileId },
      include: {
        assignedVehicle: true,
        user: { select: { id: true, name: true } },
      },
    });

    if (!driver || driver.personaType !== 'DRIVE_ONLY' || !driver.assignedVehicleId) {
      return { expired: false, unassigned: false };
    }

    const isExpired = this.isAllocationExpired(driver);
    if (!isExpired) {
      return { expired: false, unassigned: false };
    }

    // Business Rule: Check if driver has an active ongoing trip
    const activeRide = await prisma.ride.findFirst({
      where: {
        driverId: driver.id,
        status: { in: ['SEARCHING', 'ACCEPTED', 'EN_ROUTE', 'ARRIVED', 'ONGOING'] },
      },
    });

    if (activeRide && !options?.force) {
      console.log(
        `[VehicleExpiry] Postponing vehicle unassignment for driver ${driver.user?.name || driver.id}: active trip ${activeRide.bookingCode || activeRide.id} in progress`
      );
      return { expired: true, unassigned: false, reason: 'ACTIVE_TRIP_IN_PROGRESS' };
    }

    const vehicleId = driver.assignedVehicleId;
    const vehicle = driver.assignedVehicle;

    // Disconnect vehicle and set driver OFF_SHIFT & offline atomically under booking lock
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(202611, 1)`;
      await tx.driverProfile.update({
        where: { id: driver.id },
        data: {
          assignedVehicleId: null,
          vehicleAssignedAt: null,
          vehicleExpiresAt: null,
          isOnline: false,
          shiftStatus: 'OFF_SHIFT',
        },
      });
      if (vehicleId) {
        await tx.vehicle.update({
          where: { id: vehicleId },
          data: {
            isOnline: false,
            assignedDriver: { disconnect: true },
          },
        });
      }
    });

    console.log(
      `[VehicleExpiry] Auto-expired vehicle ${vehicle?.vehicleNumber || vehicleId} for DRIVE_ONLY driver ${driver.user?.name || driver.id} (Trigger: ${options?.reason || 'auto_check'})`
    );

    if (driver.userId && vehicle) {
      notificationsService
        .sendToUser({
          userId: driver.userId,
          title: '🌙 Daily Vehicle Allocation Ended',
          message: `Your daily allocation for ${vehicle.brand} ${vehicle.model} (${vehicle.vehicleNumber}) has ended. Please request a new vehicle from the Hub when you start your shift.`,
          type: 'vehicle_unassignment',
          data: {
            vehicleId: vehicle.id,
            vehicleNumber: vehicle.vehicleNumber,
            reason: 'daily_allocation_expired',
          },
          saveToDb: true,
        })
        .catch((err) => console.error('Error notifying driver of vehicle expiry:', err));
    }

    return { expired: true, unassigned: true, reason: 'EXPIRED_AND_UNASSIGNED' };
  }

  /**
   * Auto-unassign company-allocated vehicles for DRIVE_ONLY drivers at end-of-day / midnight.
   * Safety rules:
   * 1. Only targets DRIVE_ONLY persona drivers (never unassigns OWN_VEHICLE drivers who own their cars).
   * 2. Only targets vehicles not owned by the driver (company fleet / hub pool).
   * 3. Skips any driver who is currently on an active trip (SEARCHING, ACCEPTED, EN_ROUTE, ARRIVED, ONGOING).
   */
  async resetDailyDriveOnlyAllocations(options?: { force?: boolean }) {
    console.log('[Scheduler] Running daily vehicle allocation reset...');

    // 1. Find all DRIVE_ONLY drivers who currently have a vehicle assigned
    const drivers = await prisma.driverProfile.findMany({
      where: {
        personaType: 'DRIVE_ONLY',
        assignedVehicleId: { not: null },
      },
      include: {
        user: { select: { id: true, name: true, phone: true } },
        assignedVehicle: true,
      },
    });

    let resetCount = 0;
    let skippedCount = 0;
    const details: any[] = [];

    for (const driver of drivers) {
      if (!driver.assignedVehicle) continue;

      const vehicle = driver.assignedVehicle;

      // Double-safety check: Ensure vehicle is NOT owned by this driver
      if (vehicle.ownerId && vehicle.ownerId === driver.id) {
        continue;
      }

      // CRITICAL GUARD: Only unassign if allocation has ACTUALLY expired!
      if (!options?.force && !this.isAllocationExpired(driver)) {
        continue;
      }

      // Check if driver has an active ongoing trip
      const activeRide = await prisma.ride.findFirst({
        where: {
          driverId: driver.id,
          status: { in: ['SEARCHING', 'ACCEPTED', 'EN_ROUTE', 'ARRIVED', 'ONGOING'] },
        },
      });

      if (activeRide && !options?.force) {
        console.log(
          `[Scheduler] Skipping daily vehicle reset for driver ${driver.user?.name || driver.id}: active trip ${activeRide.bookingCode || activeRide.id} in progress`
        );
        skippedCount++;
        details.push({
          driverId: driver.id,
          driverName: driver.user?.name,
          vehicleId: vehicle.id,
          status: 'SKIPPED_ACTIVE_RIDE',
          activeRideId: activeRide.bookingCode || activeRide.id,
        });
        continue;
      }

      try {
        // Disconnect vehicle and set driver OFF_SHIFT & offline atomically under booking lock
        await prisma.$transaction(async (tx) => {
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(202611, 1)`;
          await tx.driverProfile.update({
            where: { id: driver.id },
            data: {
              assignedVehicleId: null,
              vehicleAssignedAt: null,
              vehicleExpiresAt: null,
              isOnline: false,
              shiftStatus: 'OFF_SHIFT',
            },
          });
          await tx.vehicle.update({
            where: { id: vehicle.id },
            data: {
              isOnline: false,
              assignedDriver: {
                disconnect: true,
              },
            },
          });
        });

        resetCount++;
        details.push({
          driverId: driver.id,
          driverName: driver.user?.name,
          vehicleId: vehicle.id,
          vehicleNumber: vehicle.vehicleNumber,
          status: 'RESET_SUCCESS',
        });

        // Send notification to the driver
        if (driver.userId) {
          notificationsService
            .sendToUser({
              userId: driver.userId,
              title: '🌙 Daily Shift Reset',
              message: `Your daily allocation for ${vehicle.brand} ${vehicle.model} (${vehicle.vehicleNumber}) has ended. Please request a new vehicle from the Hub when you start tomorrow.`,
              type: 'vehicle_unassignment',
              data: {
                vehicleId: vehicle.id,
                vehicleNumber: vehicle.vehicleNumber,
                reason: 'daily_shift_reset',
              },
              saveToDb: true,
            })
            .catch((err) => console.error('Error notifying driver of daily vehicle reset:', err));
        }
      } catch (err) {
        console.error(`[Scheduler] Error resetting vehicle allocation for driver ${driver.id}:`, err);
      }
    }

    console.log(
      `[Scheduler] Daily vehicle allocation reset complete. Reset: ${resetCount}, Skipped: ${skippedCount}`
    );

    return {
      success: true,
      timestamp: new Date().toISOString(),
      resetCount,
      skippedCount,
      details,
    };
  }

  async getVehiclePhotos(vehicleId: string) {
    return prisma.vehiclePhoto.findMany({
      where: { vehicleId },
      orderBy: { createdAt: 'asc' },
    });
  }

  async addVehiclePhoto(vehicleId: string, photoUrl: string, tag: string = 'front') {
    const vehicle = await prisma.vehicle.findUnique({ where: { id: vehicleId } });
    if (!vehicle) {
      throw new Error('Vehicle not found');
    }

    const photo = await prisma.vehiclePhoto.create({
      data: {
        vehicleId,
        photoUrl,
        tag,
      },
    });

    // Update vehiclePhoto or status for admin re-verification
    await prisma.vehicle.update({
      where: { id: vehicleId },
      data: {
        status: 'PENDING',
        ...(tag === 'front' ? { vehiclePhoto: photoUrl } : {}),
      },
    });

    return photo;
  }
}

export const vehiclesService = new VehiclesService();

