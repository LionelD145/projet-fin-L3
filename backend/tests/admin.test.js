import './setupEnv.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { pool } from '../src/config/db.js';
import { resetDb, closeAll, createUser, loginAs, HEADER, PASSWORD, jpegBytes } from './helpers.js';

const app = createApp();
let admin, adminClient, producer, producerClient, validatedAgent, validatedAgentClient;

before(async () => {
  await resetDb();
  admin = await createUser({ nom: 'Admin Test', telephone: '0500000001', role: 'ADMIN' });
  producer = await createUser({ nom: 'Producteur', telephone: '0500000002' });
  validatedAgent = await createUser({ nom: 'Agent validé', telephone: '0500000003', role: 'AGENT' });
  adminClient = await loginAs(app, admin);
  producerClient = await loginAs(app, producer);
  validatedAgentClient = await loginAs(app, validatedAgent);
});
after(closeAll);

const signup = (body) => request(app).post('/api/auth/register-agent').set(HEADER).send(body);
const login = (telephone, mot_de_passe = PASSWORD) => request(app).post('/api/auth/login').set(HEADER).send({ telephone, mot_de_passe });
const rowOf = async (telephone) => (await pool.query('SELECT * FROM utilisateur WHERE telephone = ?', [telephone]))[0][0];
const idOf = async (telephone) => (await rowOf(telephone)).id_utilisateur;

// ---------------------------------------------------------------- inscription d'un agent

test('inscription agent : compte AGENT « en_attente », mot de passe haché, AUCUNE session ouverte', async () => {
  const res = await signup({ nom: 'Nouvel Agent', telephone: '05 00-00.00.10', email: 'agent10@example.org', mot_de_passe: PASSWORD });
  assert.equal(res.status, 201);
  assert.equal(res.body.data.statut_validation, 'en_attente');
  assert.equal((res.headers['set-cookie'] || []).length, 0, 'pas de cookie de session');
  assert.equal(res.body.data.user, undefined, 'aucun utilisateur renvoyé');
  const row = await rowOf('0500000010');
  assert.equal(row.role, 'AGENT');
  assert.equal(row.statut_validation, 'en_attente');
  assert.match(row.mot_de_passe_hash, /^\$2[aby]\$/);
});

test('inscription agent : le rôle ou le statut ne peuvent pas être imposés par la requête', async () => {
  for (const extra of [{ role: 'ADMIN' }, { role: 'AGENT' }, { statut_validation: 'validee' }, { actif: 1 }]) {
    const res = await signup({ nom: 'Pirate', telephone: '0500000011', mot_de_passe: PASSWORD, ...extra });
    assert.equal(res.status, 400, JSON.stringify(extra));
  }
  assert.equal(await rowOf('0500000011'), undefined, 'aucun compte créé');
});

test('inscription producteur : inchangée, le rôle ADMIN ou AGENT reste impossible', async () => {
  const res = await request(app).post('/api/auth/register').set(HEADER).send({ nom: 'Prod X', telephone: '0500000012', mot_de_passe: PASSWORD, role: 'ADMIN' });
  assert.equal(res.status, 400);
  const ok = await request(app).post('/api/auth/register').set(HEADER).send({ nom: 'Prod X', telephone: '0500000012', mot_de_passe: PASSWORD });
  assert.equal(ok.status, 201);
  assert.equal(ok.body.data.user.role, 'PRODUCTEUR');
});

test('inscription agent : numéro déjà utilisé (409), données invalides (400), en-tête de sécurité exigé (403)', async () => {
  assert.equal((await signup({ nom: 'Doublon', telephone: '0500000010', mot_de_passe: PASSWORD })).status, 409);
  assert.equal((await signup({ nom: 'A', telephone: '0500000013', mot_de_passe: PASSWORD })).status, 400);
  assert.equal((await signup({ nom: 'Ok Nom', telephone: '0500000013', mot_de_passe: 'court1' })).status, 400);
  const noHeader = await request(app).post('/api/auth/register-agent').send({ nom: 'Ok Nom', telephone: '0500000013', mot_de_passe: PASSWORD });
  assert.equal(noHeader.status, 403);
});

// ---------------------------------------------------------------- connexion

test('connexion d’un agent en attente : refusée avec un message clair, mais seulement avec le BON mot de passe', async () => {
  const good = await login('0500000010');
  assert.equal(good.status, 403);
  assert.equal(good.body.error.code, 'COMPTE_EN_ATTENTE');
  assert.equal((good.headers['set-cookie'] || []).length, 0);

  // Mauvais mot de passe : même réponse générique que pour un numéro inconnu (on ne révèle rien).
  const bad = await login('0500000010', 'Mauvais1234');
  const unknown = await login('0599999999');
  assert.equal(bad.status, 401);
  assert.equal(unknown.status, 401);
  assert.equal(bad.body.error.code, 'IDENTIFIANTS_INCORRECTS');
  assert.deepEqual(bad.body.error, unknown.body.error);
});

test('un compte AGENT existant (validé) continue de se connecter normalement', async () => {
  const res = await login('0500000003');
  assert.equal(res.status, 200);
  assert.equal(res.body.data.user.role, 'AGENT');
});

test('l’administrateur se connecte et reçoit le rôle ADMIN', async () => {
  const res = await login('0500000001');
  assert.equal(res.status, 200);
  assert.equal(res.body.data.user.role, 'ADMIN');
});

// ---------------------------------------------------------------- droits

test('routes admin : 401 sans connexion, 403 pour producteur et agent, 200 pour l’administrateur', async () => {
  for (const [method, url] of [['get', '/api/admin/summary'], ['get', '/api/admin/agents']]) {
    assert.equal((await request(app)[method](url)).status, 401, `${url} sans session`);
    assert.equal((await producerClient[method](url)).status, 403, `${url} producteur`);
    assert.equal((await validatedAgentClient[method](url)).status, 403, `${url} agent`);
    assert.equal((await adminClient[method](url)).status, 200, `${url} admin`);
  }
  const id = await idOf('0500000010');
  assert.equal((await producerClient.patch(`/api/admin/agents/${id}`).send({ action: 'valider' })).status, 403);
  assert.equal((await validatedAgentClient.patch(`/api/admin/agents/${id}`).send({ action: 'valider' })).status, 403, 'un agent ne se valide pas lui-même ni les autres');
  assert.equal((await rowOf('0500000010')).statut_validation, 'en_attente', 'rien n’a changé');
});

test('l’administrateur n’a accès ni aux diagnostics ni aux espaces producteur, agent et fiches', async () => {
  for (const url of ['/api/diagnostics', '/api/dashboard/producer', '/api/dashboard/agent', '/api/agent/diagnostics', '/api/recommendations']) {
    assert.equal((await adminClient.get(url)).status, 403, url);
  }
  assert.equal((await adminClient.post('/api/diagnostics').attach('image', jpegBytes(), { filename: 'a.jpg', contentType: 'image/jpeg' })).status, 403);
});

test('un producteur ou un agent ne peut pas accéder à l’espace admin, même en forçant la requête', async () => {
  assert.equal((await producerClient.get('/api/admin/agents?statut=en_attente')).status, 403);
  assert.equal((await validatedAgentClient.get('/api/admin/summary')).status, 403);
});

// ---------------------------------------------------------------- liste et résumé

test('liste des agents : seulement des AGENT, demandes en attente en premier, filtre par statut, aucun hash', async () => {
  const res = await adminClient.get('/api/admin/agents');
  assert.equal(res.status, 200);
  assert.ok(res.body.data.length >= 2);
  assert.equal(res.body.data[0].etat, 'en_attente', 'les demandes en attente d’abord');
  assert.ok(res.body.data.every((a) => a.telephone !== '0500000002' && a.telephone !== '0500000001'), 'ni producteur ni admin');
  const text = JSON.stringify(res.body);
  assert.ok(!text.includes('mot_de_passe') && !text.includes('hash'));

  const pending = await adminClient.get('/api/admin/agents?statut=en_attente');
  assert.ok(pending.body.data.length >= 1 && pending.body.data.every((a) => a.etat === 'en_attente'));
  const active = await adminClient.get('/api/admin/agents?statut=actif');
  assert.ok(active.body.data.some((a) => a.telephone === '0500000003'));
  assert.equal((await adminClient.get('/api/admin/agents?statut=nimporte')).status, 400);
});

test('résumé : compteurs cohérents avec la base', async () => {
  const res = await adminClient.get('/api/admin/summary');
  assert.equal(res.status, 200);
  assert.equal(res.body.data.agents_en_attente, 1);
  assert.equal(res.body.data.agents_actifs, 1);
  assert.equal(res.body.data.producteurs, 2);
});

// ---------------------------------------------------------------- décisions

test('valider un agent : il peut ensuite se connecter, la décision est tracée (qui, quand)', async () => {
  const id = await idOf('0500000010');
  const res = await adminClient.patch(`/api/admin/agents/${id}`).send({ action: 'valider' });
  assert.equal(res.status, 200);
  assert.equal(res.body.data.agent.etat, 'actif');
  assert.equal(res.body.data.agent.decide_par, 'Admin Test');
  const row = await rowOf('0500000010');
  assert.equal(row.statut_validation, 'validee');
  assert.equal(row.decide_par, admin.id);
  assert.ok(row.date_decision);
  assert.equal((await login('0500000010')).status, 200);
});

test('refuser une demande : connexion refusée avec un message clair ; on peut ensuite la valider', async () => {
  await signup({ nom: 'Agent à refuser', telephone: '0500000020', mot_de_passe: PASSWORD });
  const id = await idOf('0500000020');
  assert.equal((await adminClient.patch(`/api/admin/agents/${id}`).send({ action: 'refuser' })).body.data.agent.etat, 'refusee');
  const l = await login('0500000020');
  assert.equal(l.status, 403);
  assert.equal(l.body.error.code, 'COMPTE_REFUSE');
  assert.equal((await adminClient.patch(`/api/admin/agents/${id}`).send({ action: 'valider' })).body.data.agent.etat, 'actif', 'une erreur de jugement se corrige');
  assert.equal((await login('0500000020')).status, 200);
});

test('désactiver un agent connecté : son accès est coupé immédiatement ; le réactiver le rétablit', async () => {
  const agentCtx = await loginAs(app, validatedAgent);
  assert.equal((await agentCtx.get('/api/agent/diagnostics')).status, 200);

  const off = await adminClient.patch(`/api/admin/agents/${validatedAgent.id}`).send({ action: 'desactiver' });
  assert.equal(off.body.data.agent.etat, 'desactive');
  assert.equal((await agentCtx.get('/api/agent/diagnostics')).status, 401, 'la session existante ne marche plus');
  const l = await login('0500000003');
  assert.equal(l.status, 401, 'message générique pour un compte désactivé');
  assert.equal(l.body.error.code, 'IDENTIFIANTS_INCORRECTS');

  const on = await adminClient.patch(`/api/admin/agents/${validatedAgent.id}`).send({ action: 'reactiver' });
  assert.equal(on.body.data.agent.etat, 'actif');
  assert.equal((await login('0500000003')).status, 200);
});

test('transitions interdites : 409 avec un message clair, rien n’est modifié', async () => {
  // refuser un agent déjà actif, valider un agent déjà actif, réactiver un agent déjà actif
  for (const action of ['refuser', 'valider', 'reactiver']) {
    const res = await adminClient.patch(`/api/admin/agents/${validatedAgent.id}`).send({ action });
    assert.equal(res.status, 409, action);
    assert.equal(res.body.error.code, 'ACTION_IMPOSSIBLE');
    assert.match(res.body.error.message, /actuellement actif/);
  }
  assert.equal((await rowOf('0500000003')).actif, 1);
});

test('décisions : le même ordre envoyé deux fois, la seconde est refusée (pas de double application)', async () => {
  await signup({ nom: 'Agent double', telephone: '0500000021', mot_de_passe: PASSWORD });
  const id = await idOf('0500000021');
  const first = await adminClient.patch(`/api/admin/agents/${id}`).send({ action: 'refuser' });
  const second = await adminClient.patch(`/api/admin/agents/${id}`).send({ action: 'refuser' });
  assert.equal(first.status, 200);
  assert.equal(second.status, 409);
});

test('l’administrateur ne peut agir que sur des AGENT : producteur, administrateur, inconnu, identifiant absurde', async () => {
  for (const id of [producer.id, admin.id, 99999]) {
    const res = await adminClient.patch(`/api/admin/agents/${id}`).send({ action: 'desactiver' });
    assert.equal(res.status, 404, `id ${id}`);
  }
  assert.equal((await adminClient.patch('/api/admin/agents/abc').send({ action: 'valider' })).status, 404);
  assert.equal((await rowOf('0500000002')).actif, 1, 'le producteur n’a pas été touché');
  assert.equal((await rowOf('0500000001')).actif, 1, 'l’administrateur non plus');
});

test('décisions : action inconnue, champ en trop (ex. role) ou en-tête manquant refusés', async () => {
  const id = await idOf('0500000021');
  assert.equal((await adminClient.patch(`/api/admin/agents/${id}`).send({ action: 'supprimer' })).status, 400);
  assert.equal((await adminClient.patch(`/api/admin/agents/${id}`).send({ action: 'valider', role: 'ADMIN' })).status, 400, 'pas de promotion cachée');
  assert.equal((await adminClient.patch(`/api/admin/agents/${id}`).send({})).status, 400);
  const sans = await request(app).patch(`/api/admin/agents/${id}`).send({ action: 'valider' });
  assert.equal(sans.status, 403);
  assert.equal((await rowOf('0500000021')).role, 'AGENT');
});

test('personne ne peut se donner le rôle ADMIN : profil, inscription et routes admin n’y mènent pas', async () => {
  assert.equal((await producerClient.patch('/api/auth/me').send({ nom: 'Producteur', email: null, role: 'ADMIN' })).status, 400);
  assert.equal((await rowOf('0500000002')).role, 'PRODUCTEUR');
});

test('un compte dont la validation est retirée en base perd l’accès même avec un jeton encore valide', async () => {
  const ctx = await loginAs(app, validatedAgent);
  assert.equal((await ctx.get('/api/agent/diagnostics')).status, 200);
  await pool.query("UPDATE utilisateur SET statut_validation = 'refusee' WHERE id_utilisateur = ?", [validatedAgent.id]);
  assert.equal((await ctx.get('/api/agent/diagnostics')).status, 401);
  await pool.query("UPDATE utilisateur SET statut_validation = 'validee' WHERE id_utilisateur = ?", [validatedAgent.id]);
});
