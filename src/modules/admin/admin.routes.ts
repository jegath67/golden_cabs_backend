import type { FastifyInstance } from 'fastify';
import { adminController } from './admin.controller';
import { personaSplitController } from '../financial/persona-split.controller';
import { licenseRenewalService } from '../drivers/license-renewal.service';
import { requireRoles } from '../../middlewares/auth.middleware';

export async function adminRoutes(app: FastifyInstance) {
  const adminGuard = { preHandler: [requireRoles(['SUPER_ADMIN', 'ADMIN', 'ZONE_ADMIN', 'DISPATCHER'])] };
  const superAdminGuard = { preHandler: [requireRoles(['SUPER_ADMIN', 'ADMIN'])] };

  // Customer Management Endpoints
  app.get('/customers', adminGuard, adminController.getCustomers.bind(adminController));
  app.get('/customers/:id', adminGuard, adminController.getCustomerById.bind(adminController));
  app.get('/customers/:id/rides', adminGuard, adminController.getCustomerRides.bind(adminController));
  app.patch('/customers/:id/status', superAdminGuard, adminController.updateCustomerStatus.bind(adminController));
  app.post('/customers', superAdminGuard, adminController.addCustomer.bind(adminController));

  // Ride Requests Management Endpoints
  app.get('/rides', adminGuard, adminController.getRides.bind(adminController));
  app.get('/rides/:id', adminGuard, adminController.getRideById.bind(adminController));
  app.get('/rides/:id/eligible-drivers', adminGuard, adminController.getEligibleDrivers.bind(adminController));
  app.patch('/rides/:id/assign', adminGuard, adminController.assignRide.bind(adminController));
  app.patch('/rides/:id/unassign', adminGuard, adminController.unassignRide.bind(adminController));
  app.patch('/rides/:id/cancel', adminGuard, adminController.cancelRide.bind(adminController));

  // Sub-Admin & Zone Admin Management Endpoints
  app.get('/sub-admins', superAdminGuard, adminController.getSubAdmins.bind(adminController));
  app.post('/sub-admins', superAdminGuard, adminController.createSubAdmin.bind(adminController));
  app.patch('/sub-admins/:id', superAdminGuard, adminController.updateSubAdmin.bind(adminController));
  app.delete('/sub-admins/:id', superAdminGuard, adminController.deleteSubAdmin.bind(adminController));

  // Driver Payouts Management Endpoints
  app.get('/payouts', adminGuard, adminController.getPayouts.bind(adminController));
  app.patch('/payouts/:id/status', superAdminGuard, adminController.updatePayoutStatus.bind(adminController));
  app.get('/settlements/overview', adminGuard, adminController.getSettlementsOverview.bind(adminController));

  // Platform Commission Settings Endpoints
  app.get('/settings/commission', adminGuard, adminController.getCommissionSettings.bind(adminController));
  app.patch('/settings/commission', superAdminGuard, adminController.updateCommissionSettings.bind(adminController));

  // Persona Revenue Split Configuration Endpoints
  app.get('/persona-splits', adminGuard, personaSplitController.list.bind(personaSplitController));
  app.post('/persona-splits', superAdminGuard, personaSplitController.create.bind(personaSplitController));
  app.patch('/persona-splits/:id/status', superAdminGuard, personaSplitController.setActiveStatus.bind(personaSplitController));

  // Driver License Renewal Review Endpoint
  app.patch('/drivers/:id/license-renewal', superAdminGuard, async (req, reply) => {
    try {
      const { id } = req.params as { id: string };
      const { action, rejectionReason } = (req.body as any) || {};
      if (action !== 'APPROVE' && action !== 'REJECT') {
        return reply.status(400).send({ success: false, message: 'action must be APPROVE or REJECT' });
      }
      const data = await licenseRenewalService.reviewRenewal(id, { action, rejectionReason });
      return reply.send({ success: true, data });
    } catch (error: any) {
      return reply.status(error.statusCode || 400).send({ success: false, message: error.message });
    }
  });

  // Payment Overview & Transactions Endpoints
  app.get('/payments', adminGuard, adminController.getPayments.bind(adminController));

  // Live Map Tracking Endpoint
  app.get('/live-map', adminGuard, adminController.getLiveMapData.bind(adminController));

  // Sidebar Notification Badge Counts Endpoint
  app.get('/sidebar-badges', adminGuard, adminController.getSidebarBadges.bind(adminController));
}
