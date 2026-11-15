import { env, assertEnv } from './config/env.js';
import { pingDb, pool } from './config/db.js';
import { createApp } from './app.js';
import { ensureUploadDir } from './middlewares/upload.js';
import { markInterruptedDiagnostics } from './services/diagnosticService.js';
import { getAiStatus } from './services/ai/aiService.js';
import { logger } from './utils/logger.js';

async function main() {
  assertEnv();
  await ensureUploadDir();
  try {
    await pingDb();
  } catch (err) {
    console.error(
      `\nImpossible de se connecter à MySQL (${env.db.host}:${env.db.port}, base "${env.db.database}").\n` +
        `Cause : ${err.code || ''} ${err.message}\n` +
        'Vérifiez que MySQL est démarré, que la base est créée (npm run db:init) et que le fichier .env est correct.\n'
    );
    process.exit(1);
  }
  await markInterruptedDiagnostics();

  const app = createApp();
  const server = app.listen(env.port, () => {
    const ai = getAiStatus();
    logger.info(`API COOPAGRI-AZA démarrée sur http://localhost:${env.port}`);
    console.log(`\nAPI COOPAGRI-AZA démarrée : http://localhost:${env.port}  (santé : /api/health)`);
    console.log(
      ai.mode === 'demo'
        ? 'IA : MODE DÉMONSTRATION (résultats simulés).'
        : ai.configured
        ? `IA : mode réel, fournisseur "${ai.provider || 'non nommé'}".`
        : `IA : mode réel NON CONFIGURÉ (variables manquantes : ${ai.missing.join(', ')}).`
    );
  });

  const shutdown = () => {
    server.close(() => pool.end().finally(() => process.exit(0)));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
