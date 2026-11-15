import './setupEnv.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { pool } from '../src/config/db.js';
import { resetDb, closeAll, createUser, loginAs, jpegBytes } from './helpers.js';

const app = createApp();

let prodA, prodB, agentUser;
let clientA, clientB, clientAgent;
let diagSuspicion, diagSain, diagIndet;

// Insère un diagnostic directement en base (sans passer par l'IA) pour contrôler les droits d'accès.
async function insertDiag(userId, resultat, etat = 'completed') {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { env } = await import('../src/config/env.js');
  const crypto = await import('node:crypto');
  const filename = `${crypto.randomUUID()}.jpg`;
  await fs.mkdir(env.uploadDir, { recursive: true });
  await fs.writeFile(path.join(env.uploadDir, filename), jpegBytes());
  const [r] = await pool.query(
    'INSERT INTO diagnostic (id_utilisateur, chemin_image, etat_traitement, resultat, score_confiance, version_modele) VALUES (?, ?, ?, ?, 0.9, ?)',
    [userId, filename, etat, resultat, 'test-v1']
  );
  return r.insertId;
}

before(async () => {
  await resetDb();
  prodA = await createUser({ nom: 'Producteur A', telephone: '0101010101' });
  prodB = await createUser({ nom: 'Producteur B', telephone: '0202020202' });
  agentUser = await createUser({ nom: 'Agent', telephone: '0303030303', role: 'AGENT' });
  clientA = await loginAs(app, prodA);
  clientB = await loginAs(app, prodB);
  clientAgent = await loginAs(app, agentUser);
  diagSuspicion = await insertDiag(prodA.id, 'suspicion_swollen_shoot');
  diagSain = await insertDiag(prodA.id, 'sain_selon_modele');
  diagIndet = await insertDiag(prodA.id, 'indetermine');
});
after(closeAll);

test('un producteur ne peut pas lire le diagnostic d’un autre en changeant l’identifiant (détail, image, recommandations)', async () => {
  for (const suffix of ['', '/image', '/recommendations']) {
    const res = await clientB.get(`/api/diagnostics/${diagSuspicion}${suffix}`);
    assert.equal(res.status, 404, `GET /api/diagnostics/${diagSuspicion}${suffix}`);
    assert.equal(res.body.error.code, 'DIAGNOSTIC_INTROUVABLE');
  }
  // Le propriétaire, lui, y accède.
  assert.equal((await clientA.get(`/api/diagnostics/${diagSuspicion}`)).status, 200);
  assert.equal((await clientA.get(`/api/diagnostics/${diagSuspicion}/image`)).status, 200);
});

test('l’historique d’un producteur ne contient que ses propres diagnostics', async () => {
  const resB = await clientB.get('/api/diagnostics');
  assert.equal(resB.status, 200);
  assert.equal(resB.body.data.length, 0);
  assert.equal(resB.body.pagination.total, 0);
  const resA = await clientA.get('/api/diagnostics');
  assert.equal(resA.body.pagination.total, 3);
});

test('identifiants d’URL malformés ou malveillants : 404, jamais d’erreur SQL', async () => {
  for (const bad of ['abc', '-1', '0', '1%20OR%201=1', '99999999999999', '1;DROP%20TABLE%20diagnostic']) {
    const res = await clientA.get(`/api/diagnostics/${bad}`);
    assert.equal(res.status, 404, bad);
  }
  const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM diagnostic');
  assert.equal(Number(n), 3, 'la table diagnostic est intacte');
});

test('un utilisateur ne peut pas modifier son rôle en envoyant une requête', async () => {
  for (const body of [
    { nom: 'Producteur A', email: '', role: 'AGENT' },
    { role: 'AGENT' },
    { nom: 'Producteur A', email: '', id_utilisateur: 999 },
    { nom: 'Producteur A', email: '', actif: 1, telephone: '0999999999' },
  ]) {
    const res = await clientA.patch('/api/auth/me').send(body);
    assert.equal(res.status, 400, JSON.stringify(body));
  }
  const [[row]] = await pool.query('SELECT role, telephone FROM utilisateur WHERE id_utilisateur = ?', [prodA.id]);
  assert.equal(row.role, 'PRODUCTEUR');
  assert.equal(row.telephone, '0101010101');
  // Et il n’accède toujours pas à l’espace agent.
  assert.equal((await clientA.get('/api/agent/diagnostics')).status, 403);
});

test('la modification légitime du profil (nom, e-mail) fonctionne', async () => {
  const res = await clientA.patch('/api/auth/me').send({ nom: 'Producteur A Modifié', email: 'a@example.org' });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.user.nom, 'Producteur A Modifié');
  assert.equal(res.body.data.user.role, 'PRODUCTEUR');
});

test('un producteur ne peut pas utiliser les routes réservées aux agents', async () => {
  for (const url of ['/api/agent/diagnostics', `/api/agent/diagnostics/${diagSuspicion}`, `/api/agent/diagnostics/${diagSuspicion}/image`, '/api/dashboard/agent']) {
    const res = await clientA.get(url);
    assert.equal(res.status, 403, url);
    assert.equal(res.body.error.code, 'ACCES_REFUSE');
  }
});

test('un agent ne peut pas utiliser les routes réservées aux producteurs', async () => {
  for (const url of ['/api/diagnostics', `/api/diagnostics/${diagSuspicion}`, '/api/dashboard/producer']) {
    const res = await clientAgent.get(url);
    assert.equal(res.status, 403, url);
  }
  const post = await clientAgent.post('/api/diagnostics').attach('image', jpegBytes(), { filename: 'a.jpg', contentType: 'image/jpeg' });
  assert.equal(post.status, 403, 'un agent ne crée pas de diagnostic');
});

test('l’agent voit les diagnostics à suivre (suspicion, indéterminé) mais pas les diagnostics "sains"', async () => {
  const list = await clientAgent.get('/api/agent/diagnostics');
  assert.equal(list.status, 200);
  const ids = list.body.data.map((d) => d.id).sort();
  assert.deepEqual(ids, [diagSuspicion, diagIndet].sort());
  assert.ok(!ids.includes(diagSain));

  const detail = await clientAgent.get(`/api/agent/diagnostics/${diagSuspicion}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.body.data.diagnostic.producteur.telephone, '0101010101');
  assert.equal((await clientAgent.get(`/api/agent/diagnostics/${diagSuspicion}/image`)).status, 200);

  for (const suffix of ['', '/image']) {
    const res = await clientAgent.get(`/api/agent/diagnostics/${diagSain}${suffix}`);
    assert.equal(res.status, 404, `diagnostic sain${suffix}`);
  }
});

test('filtre de l’agent par type', async () => {
  const s = await clientAgent.get('/api/agent/diagnostics?type=suspicion');
  assert.deepEqual(s.body.data.map((d) => d.id), [diagSuspicion]);
  const i = await clientAgent.get('/api/agent/diagnostics?type=indetermine');
  assert.deepEqual(i.body.data.map((d) => d.id), [diagIndet]);
  const bad = await clientAgent.get('/api/agent/diagnostics?type=nimporte');
  assert.equal(bad.status, 400);
});

test('l’agent n’a aucun droit d’écriture ou d’administration (première version : lecture seule)', async () => {
  for (const [method, url] of [
    ['patch', `/api/agent/diagnostics/${diagSuspicion}`],
    ['post', '/api/agent/diagnostics'],
    ['delete', `/api/agent/diagnostics/${diagSuspicion}`],
    ['post', '/api/recommendations'],
    ['patch', '/api/recommendations/1'],
    ['get', '/api/admin/users'],
  ]) {
    const res = await clientAgent[method](url).send({});
    assert.ok([403, 404].includes(res.status), `${method.toUpperCase()} ${url} -> ${res.status}`);
  }
  const [[{ n }]] = await pool.query("SELECT COUNT(*) AS n FROM utilisateur WHERE role = 'AGENT'");
  assert.equal(Number(n), 1);
});

test('les images ne sont pas servies publiquement (pas de dossier statique)', async () => {
  const [[{ chemin_image }]] = await pool.query('SELECT chemin_image FROM diagnostic WHERE id_diagnostic = ?', [diagSuspicion]);
  const anon = await (await import('supertest')).default(app);
  for (const url of [`/uploads/${chemin_image}`, `/api/uploads/${chemin_image}`, `/${chemin_image}`]) {
    const res = await anon.get(url);
    assert.ok([401, 404].includes(res.status), `${url} -> ${res.status}`);
  }
  assert.equal((await anon.get(`/api/diagnostics/${diagSuspicion}/image`)).status, 401);
});
