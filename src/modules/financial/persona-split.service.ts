import { prisma } from '../../config/prisma';
import { DriverPersona } from '../../generated/prisma/enums';
import { validateSplitPercentages } from './financial-calculator';

export interface CreatePersonaSplitInput {
  personaType: DriverPersona;
  appSharePct: number;
  driverSharePct: number;
  ownerSharePct: number;
  effectiveFrom?: Date;
  isActive?: boolean;
  createdBy?: string | null;
}

export class PersonaSplitService {
  /**
   * Creates a new persona revenue split configuration without modifying historical records.
   */
  async createSplit(input: CreatePersonaSplitInput) {
    validateSplitPercentages({
      appSharePct: input.appSharePct,
      driverSharePct: input.driverSharePct,
      ownerSharePct: input.ownerSharePct,
    });

    return prisma.personaRevenueSplit.create({
      data: {
        personaType: input.personaType,
        appSharePct: input.appSharePct,
        driverSharePct: input.driverSharePct,
        ownerSharePct: input.ownerSharePct,
        effectiveFrom: input.effectiveFrom ?? new Date(),
        isActive: input.isActive ?? true,
        createdBy: input.createdBy ?? null,
      },
    });
  }

  /**
   * Toggles active status of an existing configuration without rewriting historical percentages.
   */
  async setActiveStatus(id: string, isActive: boolean) {
    return prisma.personaRevenueSplit.update({
      where: { id },
      data: { isActive },
    });
  }

  /**
   * Returns the latest active split configuration effective at `atDate` for a persona.
   */
  async getEffectiveSplit(personaType: DriverPersona, atDate: Date = new Date()) {
    return prisma.personaRevenueSplit.findFirst({
      where: {
        personaType,
        isActive: true,
        effectiveFrom: { lte: atDate },
      },
      orderBy: [{ effectiveFrom: 'desc' }, { createdAt: 'desc' }],
    });
  }

  /**
   * Lists all split configurations (configuration history) optionally filtered by persona.
   */
  async listSplits(personaType?: DriverPersona) {
    return prisma.personaRevenueSplit.findMany({
      where: personaType ? { personaType } : undefined,
      orderBy: [{ personaType: 'asc' }, { effectiveFrom: 'desc' }, { createdAt: 'desc' }],
    });
  }
}

export const personaSplitService = new PersonaSplitService();
