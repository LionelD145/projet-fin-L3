// Outils communs aux tests. (setupEnv.js doit avoir été importé avant ce fichier.)
import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import bcrypt from 'bcryptjs';
import mysql from 'mysql2/promise';
import request from 'supertest';
import { env } from '../src/config/env.js';
import { pool } from '../src/config/db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const schemaPath = path.resolve(__dirname, '../../database/schema.sql');

export const PASSWORD = 'Motdepasse1';
export const HEADER = { 'X-Requested-With': 'COOPAGRI' };

// (Re)crée la base de test et vide toutes les tables.
export async function resetDb() {
  const conn = await mysql.createConnection({
    host: env.db.host,
    port: env.db.port,
    user: env.db.user,
    password: env.db.password,
    multipleStatements: true,
  });
  try {
    // La base de test est TOUJOURS supprimée puis recréée : ainsi une ancienne version du schéma
    // (CREATE TABLE IF NOT EXISTS ne modifie pas une table existante) ne fausse jamais les tests.
    if (!/_test$/.test(env.db.database)) throw new Error(`Refus : "${env.db.database}" n'est pas une base de test.`);
    await conn.query(`DROP DATABASE IF EXISTS \`${env.db.database}\``);
    const sql = (await fs.readFile(schemaPath, 'utf8')).replaceAll('coopagri_aza', env.db.database);
    await conn.query(sql);
    await conn.query(`USE \`${env.db.database}\`;
      INSERT INTO maladie (nom, description, statut) VALUES ('Swollen shoot du cacaoyer', 'test', 'active');`);
  } finally {
    await conn.end();
  }
  await fs.rm(env.uploadDir, { recursive: true, force: true });
  await fs.mkdir(env.uploadDir, { recursive: true });
}

export async function closeAll() {
  await pool.end();
  await fs.rm(env.uploadDir, { recursive: true, force: true });
}

export async function createUser({ nom = 'Test', telephone, role = 'PRODUCTEUR', password = PASSWORD, actif = 1, statut_validation = 'validee' }) {
  const hash = await bcrypt.hash(password, 4);
  const [r] = await pool.query(
    'INSERT INTO utilisateur (nom, telephone, mot_de_passe_hash, role, actif, statut_validation) VALUES (?, ?, ?, ?, ?, ?)',
    [nom, telephone, hash, role, actif, statut_validation]
  );
  return { id: r.insertId, telephone, password };
}

// Client HTTP avec cookies, connecté en tant que l'utilisateur donné.
export async function loginAs(app, user) {
  const agent = request.agent(app).set(HEADER);
  const res = await agent.post('/api/auth/login').send({ telephone: user.telephone, mot_de_passe: user.password });
  if (res.status !== 200) throw new Error(`Connexion de test impossible (${res.status}) : ${JSON.stringify(res.body)}`);
  return agent;
}

// --- Images de test (seule la signature du fichier compte : les premiers octets) ---
export const jpegBytes = (size = 200) =>
  Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]), Buffer.from('JFIF\0'), Buffer.alloc(size, 7)]);
export const pngBytes = () =>
  Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
    'base64'
  );

export async function upload(agent, buffer, { filename = 'photo.jpg', contentType = 'image/jpeg' } = {}) {
  return agent.post('/api/diagnostics').attach('image', buffer, { filename, contentType });
}

// Attend la fin de l'analyse en arrière-plan.
export async function waitForDiagnostic(agent, id, { timeoutMs = 6000 } = {}) {
  const start = Date.now();
  for (;;) {
    const res = await agent.get(`/api/diagnostics/${id}`);
    const d = res.body?.data?.diagnostic;
    if (d && ['completed', 'error'].includes(d.etat_traitement)) return d;
    if (Date.now() - start > timeoutMs) throw new Error(`Analyse non terminée à temps (état : ${d?.etat_traitement})`);
    await new Promise((r) => setTimeout(r, 50));
  }
}

// --- Faux service d'IA (élément de TEST uniquement, jamais utilisé par l'application) ---
// Il simule un fournisseur HTTP pour vérifier comment aiService réagit à différentes réponses.
export async function startMockProvider() {
  const state = { behavior: 'swollen', received: [], delayMs: 0 };
  const server = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', (c) => chunks.push(c));
    req.on('end', () => {
      state.received.push({ authorization: req.headers.authorization, contentType: req.headers['content-type'] });
      const send = (status, body, type = 'application/json') => {
        res.writeHead(status, { 'Content-Type': type });
        res.end(typeof body === 'string' ? body : JSON.stringify(body));
      };
      setTimeout(() => {
        switch (state.behavior) {
          case 'swollen': return send(200, { label: 'swollen_shoot', score: 0.91, model_version: 'mock-v1' });
          case 'healthy': return send(200, { label: 'healthy', score: 0.88, model_version: 'mock-v1' });
          case 'lowscore': return send(200, { label: 'swollen_shoot', score: 0.35, model_version: 'mock-v1' });
          case 'unknownlabel': return send(200, { label: 'autre_maladie', score: 0.97 });
          case 'badshape': return send(200, { foo: 'bar' });
          case 'badscore': return send(200, { label: 'swollen_shoot', score: 7 });
          case 'notjson': return send(200, '<html>oups</html>', 'text/html');
          case 'http500': return send(500, { error: 'boom' });
          default: return send(200, {});
        }
      }, state.delayMs);
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const { port } = server.address();
  return {
    state,
    url: `http://127.0.0.1:${port}/analyze`,
    port,
    close: () => new Promise((r) => server.close(r)),
  };
}

// Configure aiService pour parler au faux fournisseur.
export function useMockProvider(mock) {
  Object.assign(env.ai, {
    mode: 'real',
    apiUrl: mock.url,
    apiKey: 'cle-secrete-de-test',
    provider: 'faux-fournisseur-de-test',
    labelsSwollen: ['swollen_shoot'],
    labelsHealthy: ['healthy'],
    modelVersion: '',
    timeoutMs: 5000,
    minScore: 0.6,
  });
}

export async function rowCount(table) {
  const [[r]] = await pool.query(`SELECT COUNT(*) AS n FROM \`${table}\``);
  return Number(r.n);
}
