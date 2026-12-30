// apps/api/src/routes/export.js
import { Router } from 'express';
import * as exports from '../controllers/exportController.js';
import { requireAccess } from '../middleware/access.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

export const exportRoutes = Router();

exportRoutes.use(requireAuth, requireRole('doctor'), requireAccess('EXPORT'));

exportRoutes.get('/patients/:id/journal', exports.journal);
exportRoutes.get('/patients/:id/access-log', exports.accessLog);
exportRoutes.get('/teams/:accessId/patients', exports.teamPatients);
exportRoutes.get('/teams/:accessId/emergency-sheet', exports.emergencySheet);
exportRoutes.get('/teams/:accessId/archive', exports.archive);
exportRoutes.get('/teams/:accessId/handovers', exports.handovers);
