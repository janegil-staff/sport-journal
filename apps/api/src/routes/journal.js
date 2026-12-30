// apps/api/src/routes/journal.js
import { Router } from 'express';
import * as blocks from '../controllers/blockController.js';
import * as deletions from '../controllers/deletionController.js';
import * as journal from '../controllers/journalController.js';
import { requireAccess } from '../middleware/access.js';
import { requireAuth, requireRole } from '../middleware/auth.js';

export const journalRoutes = Router();

journalRoutes.use(requireAuth, requireRole('doctor'));

journalRoutes.get('/patients/:id', requireAccess('READ'), journal.show);
journalRoutes.post('/patients/:id/items', requireAccess('WRITE'), journal.addItem);
journalRoutes.post('/items/:id/end', requireAccess('WRITE'), journal.endItem);

journalRoutes.get('/patients/:id/doctors', requireAccess('WRITE'), blocks.doctors);
journalRoutes.post('/patients/:id/blocks', requireAccess('WRITE'), blocks.add);
journalRoutes.post('/blocks/:id/end', requireAccess('WRITE'), blocks.end);
journalRoutes.post('/patients/:id/override', requireAccess('READ'), blocks.override);
// The controller checks who may delete what
journalRoutes.post('/deletions', requireAccess('READ'), deletions.create);
journalRoutes.post('/patients/:id/delete', requireAccess('READ'), deletions.removePatient);

journalRoutes.post('/patients/:id/drafts', requireAccess('WRITE'), journal.createDraft);
journalRoutes.get('/drafts/:id', requireAccess('WRITE'), journal.showDraft);
journalRoutes.put('/drafts/:id', requireAccess('WRITE'), journal.saveDraft);
journalRoutes.delete('/drafts/:id', requireAccess('WRITE'), journal.deleteDraft);
journalRoutes.post('/drafts/:id/sign', requireAccess('SIGN'), journal.signDraft);

journalRoutes.get('/notes/:id', requireAccess('READ'), journal.showNote);
journalRoutes.post('/notes/:id/corrections', requireAccess('SIGN'), journal.correctNote);
