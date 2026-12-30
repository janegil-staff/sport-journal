// apps/api/src/routes/files.js
import express, { Router } from 'express';
import { config } from '../config.js';
import * as files from '../controllers/fileController.js';
import { requireAccess } from '../middleware/access.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

export const fileRoutes = Router();

const doctor = (right) => [requireAuth, requireRole('doctor'), requireAccess(right)];
// Base64 is a third larger than the file. Read only after the access is checked.
const uploadBody = express.json({ limit: Math.ceil(config.maxFileBytes * 1.4) });

fileRoutes.post('/patients/:id/files', doctor('ATTACH'), uploadBody, files.upload);
fileRoutes.get('/drafts/:id/files', doctor('READ'), files.listDraftFiles);
fileRoutes.get('/files/:id', doctor('READ'), files.show);
fileRoutes.get('/files/:id/pages/:page', doctor('READ'), files.showPage);
fileRoutes.delete('/files/:id', doctor('ATTACH'), files.remove);
