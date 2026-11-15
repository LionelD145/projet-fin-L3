import { logger } from '../utils/logger.js';

// Journal d'accès : méthode, chemin, statut, durée. Aucun corps de requête, aucun cookie, aucun en-tête.
export function requestLogger(req, res, next) {
  const start = process.hrtime.bigint();
  res.on('finish', () => {
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    logger.info('requête', {
      method: req.method,
      path: req.originalUrl.split('?')[0],
      status: res.statusCode,
      ms: Math.round(ms),
      user: req.user?.id_utilisateur ?? null,
    });
  });
  next();
}
