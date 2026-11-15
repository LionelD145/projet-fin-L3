import './setupEnv.js';
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { pool } from '../src/config/db.js';
import { markInterruptedDiagnostics } from '../src/services/diagnosticService.js';
import {
  resetDb, closeAll, createUser, loginAs, upload, waitForDiagnostic,
  jpegBytes, pngBytes, startMockProvider, useMockProvider, rowCount,
} from './helpers.js';

const app = createApp();
let mock;
let client;

before(async () => {
  await resetDb();
  mock = await startMockProvider();
  const u = await createUser({ telephone: '0140404040' });
  client = await loginAs(app, u);
});
after(async () => {
  await mock.close();
  await closeAll();
});
beforeEach(() => {
  useMockProvider(mock);
  mock.state.behavior = 'swollen';
  mock.state.delayMs = 0;
  mock.state.received.length = 0;
});

const filesOnDisk = async () => (await fs.readdir(env.uploadDir)).filter((f) => !f.startsWith('.'));

// ---------- Validation des fichiers ----------

test('fichier non autorisé (texte) rejeté : 415, rien d’enregistré', async () => {
  const before = await rowCount('diagnostic');
  const res = await upload(client, Buffer.from('ceci est un texte'), { filename: 'note.txt', contentType: 'text/plain' });
  assert.equal(res.status, 415);
  assert.equal(res.body.error.code, 'TYPE_FICHIER_REFUSE');
  assert.equal(await rowCount('diagnostic'), before);
});

test('faux fichier image (type MIME image/jpeg mais contenu texte) rejeté : 422', async () => {
  const res = await upload(client, Buffer.from('<?php echo "pas une image"; ?> contenu texte long'), { filename: 'faux.jpg', contentType: 'image/jpeg' });
  assert.equal(res.status, 422);
  assert.equal(res.body.error.code, 'IMAGE_ILLISIBLE');
});

test('type MIME qui ne correspond pas au contenu réel (PNG envoyé comme JPEG) rejeté', async () => {
  const res = await upload(client, pngBytes(), { filename: 'png.jpg', contentType: 'image/jpeg' });
  assert.equal(res.status, 422);
});

test('image trop volumineuse rejetée : 413', async () => {
  const res = await upload(client, jpegBytes(5000)); // la limite des tests est ~2 Ko
  assert.equal(res.status, 413);
  assert.equal(res.body.error.code, 'IMAGE_TROP_VOLUMINEUSE');
});

test('limitation des envois abusifs : 429 au-delà du plafond horaire, compté par utilisateur', async () => {
  const saved = env.rate.uploadMax;
  env.rate.uploadMax = 3; // les limiteurs sont créés avec createApp() : on en fabrique une instance dédiée
  const limitedApp = createApp();
  env.rate.uploadMax = saved;
  const u1 = await createUser({ telephone: '0160606060' });
  const u2 = await createUser({ telephone: '0160606061' });
  const c1 = await loginAs(limitedApp, u1);
  const c2 = await loginAs(limitedApp, u2);
  for (let i = 0; i < 3; i++) {
    const r = await c1.post('/api/diagnostics').field('x', 'y'); // 400 (pas d'image) mais compté
    assert.equal(r.status, 400, `envoi ${i + 1}`);
  }
  const blocked = await c1.post('/api/diagnostics').field('x', 'y');
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.error.code, 'TROP_D_ENVOIS');
  const other = await c2.post('/api/diagnostics').field('x', 'y');
  assert.equal(other.status, 400, 'un autre utilisateur n’est pas bloqué');
});

test('requête sans image : 400', async () => {
  const res = await client.post('/api/diagnostics').field('x', 'y');
  assert.equal(res.status, 400);
  assert.equal(res.body.error.code, 'IMAGE_MANQUANTE');
});

// ---------- IA non configurée ----------

test('IA réelle non configurée : message explicite 503, aucun diagnostic ni fichier créé', async () => {
  Object.assign(env.ai, { mode: 'real', apiUrl: '', apiKey: '', labelsSwollen: [], labelsHealthy: [] });
  const before = { rows: await rowCount('diagnostic'), files: (await filesOnDisk()).length };
  const status = await client.get('/api/ai/status');
  assert.equal(status.body.data.configured, false);
  assert.equal(status.body.data.mode, 'real');

  const res = await upload(client, jpegBytes());
  assert.equal(res.status, 503);
  assert.equal(res.body.error.code, 'IA_NON_CONFIGUREE');
  assert.match(res.body.error.message, /pas encore configuré/);
  assert.equal(await rowCount('diagnostic'), before.rows);
  assert.equal((await filesOnDisk()).length, before.files);
});

// ---------- Parcours complet avec un faux fournisseur HTTP ----------

test('parcours complet : envoi, analyse, résultat enregistré, image protégée, nom de fichier généré', async () => {
  const res = await upload(client, jpegBytes(), { filename: '../../evil name.jpg' });
  assert.equal(res.status, 202);
  const created = res.body.data.diagnostic;
  assert.ok(['pending', 'processing', 'completed'].includes(created.etat_traitement));
  assert.ok(!JSON.stringify(res.body).includes('chemin_image'), 'le chemin serveur n’est pas exposé');

  const done = await waitForDiagnostic(client, created.id);
  assert.equal(done.etat_traitement, 'completed');
  assert.equal(done.resultat, 'suspicion_swollen_shoot');
  assert.equal(done.score_confiance, 0.91);
  assert.equal(done.version_modele, 'mock-v1');
  assert.equal(done.est_simulation, false);
  assert.equal(done.maladie, 'Swollen shoot du cacaoyer');

  const [[row]] = await pool.query('SELECT * FROM diagnostic WHERE id_diagnostic = ?', [created.id]);
  assert.match(row.chemin_image, /^[0-9a-f-]{36}\.jpg$/, 'nom généré par le serveur');
  assert.ok(!row.chemin_image.includes('evil'));
  assert.ok((await filesOnDisk()).includes(row.chemin_image));

  const img = await client.get(done.image_url);
  assert.equal(img.status, 200);
  assert.match(img.headers['content-type'], /image\/jpeg/);
  assert.match(img.headers['cache-control'], /no-store/);
});

test('la clé API est envoyée au fournisseur mais n’apparaît jamais dans les réponses de l’API', async () => {
  const res = await upload(client, jpegBytes(300));
  const done = await waitForDiagnostic(client, res.body.data.diagnostic.id);
  assert.equal(mock.state.received.at(-1).authorization, 'Bearer cle-secrete-de-test');
  assert.match(mock.state.received.at(-1).contentType, /multipart\/form-data/);
  const all = JSON.stringify([res.body, done, (await client.get('/api/ai/status')).body]);
  assert.ok(!all.includes('cle-secrete-de-test'));
});

test('l’historique contient le diagnostic, avec pagination et filtres', async () => {
  mock.state.behavior = 'healthy';
  for (let i = 0; i < 3; i++) {
    const r = await upload(client, jpegBytes(400 + i));
    await waitForDiagnostic(client, r.body.data.diagnostic.id);
  }
  const page1 = await client.get('/api/diagnostics?limit=2&page=1');
  assert.equal(page1.status, 200);
  assert.equal(page1.body.data.length, 2);
  assert.ok(page1.body.pagination.total >= 3);
  assert.equal(page1.body.pagination.limit, 2);
  const dates = page1.body.data.map((d) => new Date(d.date_heure).getTime());
  assert.ok(dates[0] >= dates[1], 'du plus récent au plus ancien');

  const sains = await client.get('/api/diagnostics?resultat=sain_selon_modele');
  assert.ok(sains.body.data.length >= 3);
  assert.ok(sains.body.data.every((d) => d.resultat === 'sain_selon_modele'));
  assert.equal((await client.get('/api/diagnostics?limit=1000')).status, 400);
});

// ---------- Résultats indéterminés et erreurs du service IA ----------

test('score sous le seuil de prudence : résultat "indetermine", score conservé', async () => {
  mock.state.behavior = 'lowscore';
  const r = await upload(client, jpegBytes(500));
  const done = await waitForDiagnostic(client, r.body.data.diagnostic.id);
  assert.equal(done.etat_traitement, 'completed');
  assert.equal(done.resultat, 'indetermine');
  assert.equal(done.score_confiance, 0.35);
  assert.deepEqual(done.recommandations, []);
  assert.equal(done.maladie, null);
});

test('réponse du fournisseur inutilisable (JSON sans les bons champs, score hors plage, non JSON, étiquette inconnue) : "indetermine"', async () => {
  for (const behavior of ['badshape', 'badscore', 'notjson', 'unknownlabel']) {
    mock.state.behavior = behavior;
    const r = await upload(client, jpegBytes(600 + behavior.length));
    const done = await waitForDiagnostic(client, r.body.data.diagnostic.id);
    assert.equal(done.etat_traitement, 'completed', behavior);
    assert.equal(done.resultat, 'indetermine', behavior);
  }
});

test('erreur HTTP du fournisseur : état "error", pas de résultat', async () => {
  mock.state.behavior = 'http500';
  const r = await upload(client, jpegBytes(700));
  const done = await waitForDiagnostic(client, r.body.data.diagnostic.id);
  assert.equal(done.etat_traitement, 'error');
  assert.equal(done.resultat, null);
  assert.equal(done.score_confiance, null);
});

test('fournisseur trop lent : délai dépassé, état "error"', async () => {
  mock.state.delayMs = 1200;
  env.ai.timeoutMs = 300;
  const r = await upload(client, jpegBytes(800));
  const done = await waitForDiagnostic(client, r.body.data.diagnostic.id);
  assert.equal(done.etat_traitement, 'error');
  assert.equal(done.resultat, null);
});

test('fournisseur injoignable (aucun serveur à l’adresse) : état "error"', async () => {
  env.ai.apiUrl = 'http://127.0.0.1:1/analyze';
  const r = await upload(client, jpegBytes(900));
  const done = await waitForDiagnostic(client, r.body.data.diagnostic.id);
  assert.equal(done.etat_traitement, 'error');
  assert.equal(done.resultat, null);
});

test('échec d’enregistrement en base : erreur 500 claire et aucun fichier orphelin', async () => {
  const before = (await filesOnDisk()).length;
  await pool.query('RENAME TABLE diagnostic TO diagnostic_hors_service');
  let res;
  try {
    res = await upload(client, jpegBytes(1000));
  } finally {
    await pool.query('RENAME TABLE diagnostic_hors_service TO diagnostic');
  }
  assert.equal(res.status, 500);
  assert.equal(res.body.error.code, 'ENREGISTREMENT_ECHOUE');
  assert.ok(!JSON.stringify(res.body).includes('diagnostic_hors_service'), 'aucun détail SQL exposé');
  assert.equal((await filesOnDisk()).length, before);
});

test('analyses interrompues par un redémarrage : repassées en "error" au démarrage', async () => {
  const u = await createUser({ telephone: '0150505050' });
  const [r] = await pool.query(
    "INSERT INTO diagnostic (id_utilisateur, chemin_image, etat_traitement) VALUES (?, 'x.jpg', 'processing')",
    [u.id]
  );
  const n = await markInterruptedDiagnostics();
  assert.ok(n >= 1);
  const [[row]] = await pool.query('SELECT etat_traitement FROM diagnostic WHERE id_diagnostic = ?', [r.insertId]);
  assert.equal(row.etat_traitement, 'error');
});

// ---------- Mode démonstration ----------

test('mode démonstration : résultat SIMULÉ, clairement signalé (est_simulation + version "demo-simulation")', async () => {
  Object.assign(env.ai, { mode: 'demo', apiUrl: '', apiKey: '' });
  const status = await client.get('/api/ai/status');
  assert.equal(status.body.data.mode, 'demo');
  assert.match(status.body.data.message, /SIMUL/);

  const r = await upload(client, jpegBytes(1100));
  assert.equal(r.status, 202);
  const done = await waitForDiagnostic(client, r.body.data.diagnostic.id);
  assert.equal(done.etat_traitement, 'completed');
  assert.equal(done.est_simulation, true);
  assert.equal(done.version_modele, 'demo-simulation');
  assert.ok(['sain_selon_modele', 'suspicion_swollen_shoot', 'indetermine'].includes(done.resultat));
});

test('mode démonstration : refusé au démarrage en production (sauf autorisation explicite)', async () => {
  const { assertEnv } = await import('../src/config/env.js');
  const saved = { nodeEnv: env.nodeEnv, isProduction: env.isProduction, mode: env.ai.mode, secure: env.cookieSecure, allow: env.ai.allowDemoInProduction };
  try {
    Object.assign(env, { isProduction: true, cookieSecure: true });
    env.ai.mode = 'demo';
    env.ai.allowDemoInProduction = false;
    assert.throws(() => assertEnv(), /démonstration est désactivé en production/);
    env.ai.allowDemoInProduction = true;
    assert.doesNotThrow(() => assertEnv());
  } finally {
    Object.assign(env, { nodeEnv: saved.nodeEnv, isProduction: saved.isProduction, cookieSecure: saved.secure });
    env.ai.mode = saved.mode;
    env.ai.allowDemoInProduction = saved.allow;
  }
});
