// apps/api/src/routes/admin.js
import { Router } from 'express';
import * as access from '../controllers/accessController.js';
import * as audit from '../controllers/auditController.js';
import * as users from '../controllers/userController.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { ownFederation } from '../middleware/federation.js';

export const adminRoutes = Router();

adminRoutes.use(requireAuth, requireRole('admin'), ownFederation);

adminRoutes.get('/users', users.list);
adminRoutes.post('/users', users.create);
adminRoutes.get('/users/:id', users.show);
adminRoutes.post('/users/:id/invite', users.resendInvite);
adminRoutes.post('/users/:id/reset', users.reset);
adminRoutes.post('/users/:id/verify-hpr', users.verifyHpr);
adminRoutes.post('/users/:id/block', users.block);

adminRoutes.get('/teams', access.teams);
adminRoutes.get('/access', access.list);
adminRoutes.post('/access', access.grant);
adminRoutes.post('/access/review', access.review);
adminRoutes.patch('/access/:id', access.extend);
adminRoutes.post('/access/:id/revoke', access.revoke);

adminRoutes.get('/audit', audit.list);
adminRoutes.get('/audit/verify', audit.verify);
