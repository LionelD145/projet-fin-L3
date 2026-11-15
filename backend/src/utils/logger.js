// Journalisation technique minimale (une ligne JSON par événement).
// Règle : on ne journalise JAMAIS de mot de passe, de jeton, de clé API ni de corps de requête.
import { env } from '../config/env.js';

const levels = { debug: 10, info: 20, warn: 30, error: 40, silent: 100 };
const threshold = levels[env.isTest && env.logLevel === 'info' ? 'silent' : env.logLevel] ?? 20;

// Garde-fou : retire tout champ sensible qui aurait été passé par erreur.
const SENSITIVE = /pass|pwd|secret|token|authorization|api[-_]?key|cookie|hash/i;
function clean(meta) {
  if (!meta || typeof meta !== 'object') return meta;
  const out = {};
  for (const [k, v] of Object.entries(meta)) {
    out[k] = SENSITIVE.test(k) ? '[masqué]' : v;
  }
  return out;
}

function write(level, message, meta) {
  if (levels[level] < threshold) return;
  const line = JSON.stringify({ t: new Date().toISOString(), level, message, ...clean(meta) });
  (level === 'error' || level === 'warn' ? console.error : console.log)(line);
}

export const logger = {
  debug: (m, meta) => write('debug', m, meta),
  info: (m, meta) => write('info', m, meta),
  warn: (m, meta) => write('warn', m, meta),
  error: (m, meta) => write('error', m, meta),
};
