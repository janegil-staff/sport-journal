// apps/api/src/routes/auth.js
import { Router } from 'express';
import * as auth from '../controllers/authController.js';
import { requireAuth } from '../middleware/auth.js';
import { authLimiter } from '../middleware/rateLimit.js';

export const authRoutes = Router();

authRoutes.post('/login', authLimiter, auth.login);
authRoutes.post('/verify', authLimiter, auth.verify);
authRoutes.post('/activate/start', authLimiter, auth.startActivation);
authRoutes.post('/activate', authLimiter, auth.activate);
authRoutes.get('/me', requireAuth, auth.me);
authRoutes.post('/logout', requireAuth, auth.logout);
