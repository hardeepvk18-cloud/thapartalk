import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import helmet from 'helmet';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import morgan from 'morgan';
import { config } from './config.js';
import { errorHandler } from './lib/http.js';
import { loadUser } from './middleware/auth.js';
import { checkOrigin } from './middleware/origin.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/users.js';
import postRoutes from './routes/posts.js';
import commentRoutes from './routes/comments.js';
import voteRoutes from './routes/votes.js';
import flagRoutes from './routes/flags.js';
import modRoutes, { modLogRouter } from './routes/mod.js';
import canteenRoutes from './routes/canteens.js';
import notificationRoutes from './routes/notifications.js';
import uploadRoutes from './routes/uploads.js';
import metaRoutes from './routes/meta.js';
import wikiRoutes from './routes/wiki.js';
import campusRoutes from './routes/campus.js';
import adminRoutes from './routes/admin.js';
import petitionRoutes from './routes/petitions.js';
import pushRoutes from './routes/push.js';
import pactRoutes from './routes/pact.js';
import snapRoutes from './routes/snaps.js';

export function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          'img-src': ["'self'", 'data:', 'blob:'],
          'connect-src': ["'self'"],
        },
      },
    }),
  );
  app.use(compression());
  if (!config.isTest) app.use(morgan(config.isProd ? 'combined' : 'dev'));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  const api = express.Router();
  api.use(checkOrigin);
  api.use(loadUser);
  api.use('/meta', metaRoutes);
  api.use('/auth', authRoutes);
  api.use('/users', userRoutes);
  api.use('/posts', postRoutes);
  api.use('/comments', commentRoutes);
  api.use('/votes', voteRoutes);
  api.use('/flags', flagRoutes);
  api.use('/mod', modRoutes);
  api.use('/modlog', modLogRouter);
  api.use('/canteens', canteenRoutes);
  api.use('/notifications', notificationRoutes);
  api.use('/uploads', uploadRoutes);
  api.use('/wiki', wikiRoutes);
  api.use('/campus', campusRoutes);
  api.use('/admin', adminRoutes);
  api.use('/petitions', petitionRoutes);
  api.use('/push', pushRoutes);
  api.use('/pact', pactRoutes);
  api.use('/snaps', snapRoutes);
  api.get('/health', (req, res) => res.json({ ok: true }));
  api.use((req, res) => res.status(404).json({ error: 'Not found' }));
  app.use('/api', api);

  app.use('/uploads', express.static(config.uploadDir, { maxAge: '30d', immutable: true }));

  // In production the built React app is served from the same origin — no CORS needed.
  if (fs.existsSync(config.clientDist)) {
    app.use(express.static(config.clientDist, { index: false, maxAge: '1h' }));
    app.get(/^\/(?!api\/|uploads\/).*/, (req, res) => res.sendFile(path.join(config.clientDist, 'index.html')));
  }

  app.use(errorHandler);
  return app;
}
