// apps/api/src/app.js
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { config } from './config.js';
import { errorHandler, notFound } from './middleware/errors.js';
import { adminRoutes } from './routes/admin.js';
import { authRoutes } from './routes/auth.js';
import { exportRoutes } from './routes/export.js';
import { fileRoutes } from './routes/files.js';
import { journalRoutes } from './routes/journal.js';
import { passkeyRoutes } from './routes/passkeys.js';
import { patientRoutes } from './routes/patients.js';

export const app = express();

app.set('trust proxy', config.trustProxy);
app.use(helmet());
app.use(cors({ origin: config.corsOrigins }));
app.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

// Before the general limit below, because uploads are larger
app.use('/journal', fileRoutes);
app.use(express.json({ limit: '200kb' }));

app.get('/health', (req, res) => res.json({ ok: true }));
app.use('/auth', authRoutes);
app.use('/passkeys', passkeyRoutes);
app.use('/admin', adminRoutes);
app.use('/patients', patientRoutes);
app.use('/journal', journalRoutes);
app.use('/export', exportRoutes);

app.use(notFound);
app.use(errorHandler);
