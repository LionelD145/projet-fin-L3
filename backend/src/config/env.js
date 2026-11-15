// Lecture et validation des variables d'environnement.
// Si une valeur essentielle est absente ou dangereuse, le serveur refuse de démarrer
// (mieux vaut une erreur claire au lancement qu'un comportement dangereux plus tard).
import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendRoot = path.resolve(__dirname, '../..');

const str = (v, d = '') => (v === undefined || v === null ? d : String(v).trim());
const num = (v, d) => {
  const n = Number(v);
  return v === undefined || v === '' || Number.isNaN(n) ? d : n;
};
const bool = (v, d = false) =>
  v === undefined || v === '' ? d : ['1', 'true', 'yes', 'oui'].includes(String(v).toLowerCase());
const list = (v) =>
  str(v)
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);

const nodeEnv = str(process.env.NODE_ENV, 'development');
const isProduction = nodeEnv === 'production';

export const env = {
  nodeEnv,
  isProduction,
  isTest: nodeEnv === 'test',
  port: num(process.env.PORT, 4000),
  frontendOrigins: str(process.env.FRONTEND_ORIGIN, 'http://localhost:5173')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  trustProxy: bool(process.env.TRUST_PROXY, false),
  serveFrontend: bool(process.env.SERVE_FRONTEND, false),

  db: {
    host: str(process.env.DB_HOST, 'localhost'),
    port: num(process.env.DB_PORT, 3306),
    user: str(process.env.DB_USER),
    password: str(process.env.DB_PASSWORD),
    database: str(process.env.DB_NAME, 'coopagri_aza'),
  },

  jwtSecret: str(process.env.JWT_SECRET),
  sessionHours: num(process.env.SESSION_HOURS, 8),
  cookieSecure: bool(process.env.COOKIE_SECURE, false),
  bcryptRounds: num(process.env.BCRYPT_ROUNDS, 12),

  uploadDir: path.resolve(backendRoot, str(process.env.UPLOAD_DIR, 'uploads')),
  maxUploadBytes: Math.round(num(process.env.MAX_UPLOAD_MB, 5) * 1024 * 1024),

  ai: {
    mode: str(process.env.AI_MODE, 'real').toLowerCase(), // 'real' ou 'demo'
    allowDemoInProduction: bool(process.env.AI_ALLOW_DEMO_IN_PRODUCTION, false),
    provider: str(process.env.AI_PROVIDER),
    apiUrl: str(process.env.AI_API_URL),
    apiKey: str(process.env.AI_API_KEY),
    imageField: str(process.env.AI_IMAGE_FIELD, 'image'),
    modelVersion: str(process.env.AI_MODEL_VERSION),
    labelsSwollen: list(process.env.AI_LABELS_SWOLLEN),
    labelsHealthy: list(process.env.AI_LABELS_HEALTHY),
    timeoutMs: num(process.env.AI_TIMEOUT_MS, 20000),
    minScore: num(process.env.AI_MIN_SCORE, 0.6),
  },

  rate: {
    loginMax: num(process.env.LOGIN_MAX_ATTEMPTS, 5),
    loginWindowMs: num(process.env.LOGIN_WINDOW_MIN, 15) * 60 * 1000,
    uploadMax: num(process.env.UPLOAD_MAX_PER_HOUR, 20),
    agentSignupMax: num(process.env.AGENT_SIGNUP_MAX_PER_HOUR, 5),
  },

  logLevel: str(process.env.LOG_LEVEL, 'info'),
};

export function assertEnv() {
  const problems = [];
  if (env.jwtSecret.length < 32) {
    problems.push('JWT_SECRET est absent ou trop court (32 caractères minimum).');
  }
  if (!env.db.user) problems.push('DB_USER est absent.');
  if (!['real', 'demo'].includes(env.ai.mode)) problems.push('AI_MODE doit valoir "real" ou "demo".');
  if (env.isProduction && env.ai.mode === 'demo' && !env.ai.allowDemoInProduction) {
    problems.push(
      'Le mode démonstration est désactivé en production. Utilisez AI_MODE=real ' +
        '(ou, en connaissance de cause, AI_ALLOW_DEMO_IN_PRODUCTION=true).'
    );
  }
  if (env.isProduction && !env.cookieSecure) {
    problems.push('En production, COOKIE_SECURE doit valoir true (HTTPS obligatoire).');
  }
  if (problems.length) {
    throw new Error('Configuration invalide :\n - ' + problems.join('\n - '));
  }
}
