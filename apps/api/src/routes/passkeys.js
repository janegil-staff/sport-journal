// apps/api/src/routes/passkeys.js
import { Router } from 'express';
import * as passkeys from '../controllers/passkeyController.js';
import { requireAuth } from '../middleware/auth.js';
import { authLimiter } from '../middleware/rateLimit.js';

export const passkeyRoutes = Router();

passkeyRoutes.get('/apps', passkeys.apps);
passkeyRoutes.post('/sign-in/start', authLimiter, passkeys.startSignIn);
passkeyRoutes.post('/sign-in', authLimiter, passkeys.signIn);

passkeyRoutes.get('/', requireAuth, passkeys.list);
passkeyRoutes.post('/start', requireAuth, passkeys.startAdding);
passkeyRoutes.post('/', requireAuth, passkeys.add);
passkeyRoutes.delete('/:id', requireAuth, passkeys.remove);
