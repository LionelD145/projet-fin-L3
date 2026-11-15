// Gestion centrale des erreurs : réponses JSON homogènes, sans détail technique pour l'utilisateur.
import multer from 'multer';
import { HttpError } from '../utils/httpError.js';
import { logger } from '../utils/logger.js';
import { env } from '../config/env.js';

export function notFound(req, res, next) {
  next(new HttpError(404, 'ROUTE_INTROUVABLE', 'Ressource introuvable.'));
}

// eslint-disable-next-line no-unused-vars
export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);

  let status = 500;
  let code = 'ERREUR_SERVEUR';
  let message = "Une erreur est survenue de notre côté. Réessayez dans un instant.";
  let details;

  if (err instanceof HttpError) {
    ({ status, code, message, details } = err);
  } else if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      status = 413;
      code = 'IMAGE_TROP_VOLUMINEUSE';
      message = `Image trop volumineuse. La taille maximale est de ${Math.round(env.maxUploadBytes / 1024 / 1024)} Mo.`;
    } else {
      status = 400;
      code = 'ENVOI_INVALIDE';
      message = "L'envoi du fichier est invalide.";
    }
  } else if (err.type === 'entity.parse.failed') {
    status = 400;
    code = 'JSON_INVALIDE';
    message = 'Les données envoyées sont illisibles.';
  } else if (err.type === 'entity.too.large') {
    status = 413;
    code = 'CORPS_TROP_GRAND';
    message = 'Les données envoyées sont trop volumineuses.';
  }

  if (status >= 500) {
    // Détail technique uniquement dans le journal, jamais dans la réponse.
    logger.error('Erreur non gérée', { method: req.method, path: req.path, error: err.message, stack: err.stack });
  }
  res.status(status).json({ error: { code, message, ...(details ? { details } : {}) } });
}
