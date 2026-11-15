// Authentification et contrôle des rôles.
// Le jeton est lu dans un cookie "httpOnly" (invisible pour le JavaScript de la page).
// À chaque requête on relit l'utilisateur en base : un compte désactivé ou un rôle modifié
// prend effet immédiatement, sans attendre l'expiration du jeton.
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import { pool } from '../config/db.js';
import { HttpError, asyncHandler } from '../utils/httpError.js';

export const COOKIE_NAME = 'coopagri_token';

export function cookieOptions() {
  return {
    httpOnly: true,
    sameSite: 'lax',
    secure: env.cookieSecure,
    path: '/',
  };
}

export function issueSession(res, user) {
  const token = jwt.sign({ sub: user.id_utilisateur }, env.jwtSecret, {
    expiresIn: `${env.sessionHours}h`,
    algorithm: 'HS256',
  });
  res.cookie(COOKIE_NAME, token, { ...cookieOptions(), maxAge: env.sessionHours * 3600 * 1000 });
}

export function clearSession(res) {
  res.clearCookie(COOKIE_NAME, cookieOptions());
}

export const authenticate = asyncHandler(async (req, res, next) => {
  const token = req.cookies?.[COOKIE_NAME];
  if (!token) throw new HttpError(401, 'NON_AUTHENTIFIE', 'Veuillez vous connecter pour continuer.');

  let payload;
  try {
    payload = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] });
  } catch (err) {
    clearSession(res);
    if (err.name === 'TokenExpiredError') {
      throw new HttpError(401, 'SESSION_EXPIREE', 'Votre session a expiré. Veuillez vous reconnecter.');
    }
    throw new HttpError(401, 'NON_AUTHENTIFIE', 'Session invalide. Veuillez vous reconnecter.');
  }

  const [rows] = await pool.query(
    'SELECT id_utilisateur, nom, telephone, email, role, actif, statut_validation, date_creation FROM utilisateur WHERE id_utilisateur = ?',
    [payload.sub]
  );
  const user = rows[0];
  // Un compte désactivé, ou dont la validation a été retirée, perd son accès immédiatement.
  if (!user || !user.actif || user.statut_validation !== 'validee') {
    clearSession(res);
    throw new HttpError(401, 'NON_AUTHENTIFIE', 'Session invalide. Veuillez vous reconnecter.');
  }
  req.user = user;
  next();
});

export const requireRole = (...roles) => (req, res, next) => {
  if (!req.user || !roles.includes(req.user.role)) {
    return next(new HttpError(403, 'ACCES_REFUSE', "Vous n'avez pas le droit d'accéder à cette ressource."));
  }
  next();
};
