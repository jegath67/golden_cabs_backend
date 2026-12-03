import { FastifyReply, FastifyRequest } from 'fastify';
import { DriverPersona } from '../../generated/prisma/enums';
import { personaSplitService } from './persona-split.service';

export class PersonaSplitController {
  async list(req: FastifyRequest, reply: FastifyReply) {
    try {
      const { personaType } = (req.query as { personaType?: string }) || {};
      const validPersona =
        personaType && Object.values(DriverPersona).includes(personaType as DriverPersona)
          ? (personaType as DriverPersona)
          : undefined;
      const data = await personaSplitService.listSplits(validPersona);
      return reply.send({ success: true, data });
    } catch (error: any) {
      return reply.status(400).send({ success: false, message: error.message || 'Failed to list persona splits' });
    }
  }

  async create(req: FastifyRequest, reply: FastifyReply) {
    try {
      const body = (req.body as any) || {};
      const personaType = body.personaType as DriverPersona;
      if (!personaType || !Object.values(DriverPersona).includes(personaType)) {
        return reply.status(400).send({
          success: false,
          message: 'Valid personaType (DRIVE_ONLY, OWN_VEHICLE, RENTAL) is required',
        });
      }

      const appSharePct = Number(body.appSharePct);
      const driverSharePct = Number(body.driverSharePct);
      const ownerSharePct = Number(body.ownerSharePct ?? 0);
      const effectiveFrom = body.effectiveFrom ? new Date(body.effectiveFrom) : new Date();
      const isActive = body.isActive !== undefined ? Boolean(body.isActive) : true;
      const createdBy = (req as any).user?.id ?? null;

      const created = await personaSplitService.createSplit({
        personaType,
        appSharePct,
        driverSharePct,
        ownerSharePct,
        effectiveFrom,
        isActive,
        createdBy,
      });

      return reply.status(201).send({ success: true, data: created });
    } catch (error: any) {
      return reply.status(400).send({ success: false, message: error.message || 'Failed to create persona split' });
    }
  }

  async setActiveStatus(req: FastifyRequest, reply: FastifyReply) {
    try {
      const { id } = req.params as { id: string };
      const { isActive } = (req.body as { isActive?: boolean }) || {};
      if (typeof isActive !== 'boolean') {
        return reply.status(400).send({ success: false, message: 'isActive boolean is required' });
      }
      const updated = await personaSplitService.setActiveStatus(id, isActive);
      return reply.send({ success: true, data: updated });
    } catch (error: any) {
      return reply.status(400).send({ success: false, message: error.message || 'Failed to update persona split status' });
    }
  }
}

export const personaSplitController = new PersonaSplitController();
