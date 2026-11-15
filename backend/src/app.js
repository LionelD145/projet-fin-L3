import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import helmet from 'helmet';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import { env } from './config/env.js';
import { pingDb } from './config/db.js';
import { requestLogger } from './middlewares/requestLogger.js';
import { requireCustomHeader, createLimiters } from './middlewares/security.js';
import { notFound, errorHandler } from './middlewares/errorHandler.js';
import { buildRouter } from './routes/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  if (env.trustProxy) app.set('trust proxy', 1); // à activer derrière un reverse proxy HTTPS

  // En-têtes de sécurité (helmet). On garde la politique stricte par défaut, avec une seule
  // exception : "blob:" pour les images, afin que l'aperçu de la photo choisie (adresse locale
  // créée par le navigateur) puisse s'afficher avant l'envoi.
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          ...helmet.contentSecurityPolicy.getDefaultDirectives(),
          'img-src': ["'self'", 'data:', 'blob:'],
        },
      },
    })
  );
  app.use(
    cors({
      origin(origin, cb) {
        // Requêtes sans en-tête Origin (même origine, outils en ligne de commande) : acceptées.
        if (!origin || env.frontendOrigins.includes(origin)) return cb(null, true);
        cb(null, false); // origine non autorisée : aucun en-tête CORS n'est renvoyé
      },
      credentials: true,
      methods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
      allowedHeaders: ['Content-Type', 'X-Requested-With'],
    })
  );
  app.use(requestLogger);
  app.use(express.json({ limit: '50kb' }));
  app.use(cookieParser());

  // Les réponses de l'API sont personnelles et changent en permanence (état d'une analyse,
  // recommandations…) : on interdit tout cache du navigateur, pour qu'une page affiche
  // toujours l'état réel et non une ancienne réponse mémorisée.
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  app.get('/api/health', async (req, res) => {
    try {
      await pingDb();
      res.json({ data: { status: 'ok', database: 'ok' } });
    } catch {
      res.status(503).json({ error: { code: 'BASE_INDISPONIBLE', message: 'Base de données indisponible.' } });
    }
  });

  app.use('/api', requireCustomHeader);
  app.use('/api', buildRouter(createLimiters()));
  app.use('/api', notFound);

  // Option de déploiement : servir l'interface compilée (frontend/dist) depuis le même serveur.
  if (env.serveFrontend) {
    const dist = path.resolve(__dirname, '../../frontend/dist');
    if (fs.existsSync(dist)) {
      app.use(express.static(dist));
      app.get('*', (req, res) => res.sendFile(path.join(dist, 'index.html')));
    }
  }

  app.use(errorHandler);
  return app;
}
