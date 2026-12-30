// apps/api/src/routes/patients.js
import { Router } from 'express';
import * as patients from '../controllers/patientController.js';
import { requireAccess } from '../middleware/access.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

export const patientRoutes = Router();

patientRoutes.use(requireAuth, requireRole('doctor'));

patientRoutes.post('/search', requireAccess('READ'), patients.search);
patientRoutes.post('/', requireAccess('WRITE'), patients.create);
patientRoutes.get('/:id', requireAccess('READ'), patients.show);
patientRoutes.put('/:id', requireAccess('WRITE'), patients.update);
