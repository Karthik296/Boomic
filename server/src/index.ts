import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import { getDb, initSchema } from './db/database.js';
import { seedIfEmpty } from './db/seed.js';
import authRoutes from './routes/authRoutes.js';
import componentRoutes from './routes/componentRoutes.js';
import deployRoutes from './routes/deployRoutes.js';
import executionRoutes from './routes/executionRoutes.js';
import apiManagementRoutes from './routes/apiManagementRoutes.js';
import { startScheduler } from './services/scheduler.js';

dotenv.config();

const PORT = Number(process.env.PORT || 4000);

export async function createApp() {
  const db = getDb();
  await initSchema(db);
  await seedIfEmpty();

  const app = express();
  app.use(helmet({ contentSecurityPolicy: false }));
  app.use(cors({ origin: process.env.CORS_ORIGIN || true, credentials: true }));
  app.use(express.json({ limit: '10mb' }));
  app.use(express.text({ limit: '10mb', type: ['text/plain', 'text/csv', 'application/xml'] }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'boomic-ipaas', dbDriver: db.driver, time: new Date().toISOString() });
  });

  app.use('/api', authRoutes);
  app.use('/api', componentRoutes);
  app.use('/api', deployRoutes);
  app.use('/api', executionRoutes);
  app.use('/', apiManagementRoutes);

  // Serve built client in production
  const clientDist = path.resolve(process.cwd(), '..', 'client', 'dist');
  const altClientDist = path.resolve(process.cwd(), 'client', 'dist');
  const staticDir = fs.existsSync(clientDist) ? clientDist : fs.existsSync(altClientDist) ? altClientDist : null;
  if (staticDir) {
    app.use(express.static(staticDir));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/gateway')) return next();
      res.sendFile(path.join(staticDir, 'index.html'));
    });
  }

  return app;
}

const isMain = process.argv[1] && process.argv[1].endsWith('index.ts') || process.argv[1]?.endsWith('index.js');
if (isMain) {
  createApp()
    .then((app) => {
      startScheduler();
      app.listen(PORT, () => {
        console.log(`BoomiC iPaaS API server running on http://localhost:${PORT}`);
      });
    })
    .catch((err) => {
      console.error('Failed to start BoomiC server:', err);
      process.exit(1);
    });
}
