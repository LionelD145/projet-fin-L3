import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';
import { HttpError } from '../utils/httpError.js';
import { normalizePhone } from '../validators/schemas.js';

// Défense CSRF complémentaire au cookie SameSite=Lax : toute requête qui modifie des données
// doit porter cet en-tête personnalisé. Un site tiers ne peut pas l'ajouter sans déclencher
// une vérification CORS, que notre configuration refuse.
export const CSRF_HEADER = 'x-requested-with';
export const CSRF_VALUE = 'COOPAGRI';

export function requireCustomHeader(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (req.headers[CSRF_HEADER] !== CSRF_VALUE) {
    return next(new HttpError(403, 'EN_TETE_REQUIS', 'Requête refusée (en-tête de sécurité manquant).'));
  }
  next();
}

const tooMany = (code, message) => (req, res) =>
  res.status(429).json({ error: { code, message } });

// Création des limiteurs à chaque création d'application : leur compteur (en mémoire)
// ne se mélange donc pas entre deux instances (utile pour les tests).
export function createLimiters() {
  return {
    // Tentatives de connexion : comptées par numéro de téléphone visé (échecs seulement).
    login: rateLimit({
      windowMs: env.rate.loginWindowMs,
      limit: env.rate.loginMax,
      skipSuccessfulRequests: true,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      keyGenerator: (req) => `tel:${normalizePhone(req.body?.telephone) || req.ip}`,
      handler: tooMany(
        'TROP_DE_TENTATIVES',
        'Trop de tentatives de connexion. Patientez quelques minutes avant de réessayer.'
      ),
    }),
    // Garde-fou général sur les routes d'authentification (par adresse IP).
    authIp: rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 100,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      handler: tooMany('TROP_DE_REQUETES', 'Trop de requêtes. Réessayez plus tard.'),
    }),
    // Demandes d'inscription d'agents (par adresse IP, réussites seulement) : empêche de noyer la liste
    // de validation de l'administrateur avec des centaines de fausses demandes.
    agentSignup: rateLimit({
      windowMs: 60 * 60 * 1000,
      limit: env.rate.agentSignupMax,
      skipFailedRequests: true,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      handler: tooMany('TROP_DE_DEMANDES', "Trop de demandes d'inscription depuis cette connexion. Réessayez plus tard."),
    }),
    // Envois d'images : comptés par utilisateur connecté.
    upload: rateLimit({
      windowMs: 60 * 60 * 1000,
      limit: env.rate.uploadMax,
      standardHeaders: 'draft-7',
      legacyHeaders: false,
      keyGenerator: (req) => `user:${req.user?.id_utilisateur ?? req.ip}`,
      handler: tooMany('TROP_D_ENVOIS', "Vous avez envoyé trop d'images en peu de temps. Réessayez plus tard."),
    }),
  };
}
