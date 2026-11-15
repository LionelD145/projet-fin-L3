import './setupEnv.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';
import { pool } from '../src/config/db.js';
import { resetDb, closeAll, createUser, loginAs, HEADER, PASSWORD } from './helpers.js';

const app = createApp();

before(resetDb);
after(closeAll);

const cookieOf = (res) => (res.headers['set-cookie'] || []).join(';');

test('inscription valide : compte PRODUCTEUR créé, mot de passe haché, cookie httpOnly', async () => {
  const res = await request(app)
    .post('/api/auth/register')
    .set(HEADER)
    .send({ nom: 'Kouadio Test', telephone: '01 23-45.67.89', email: '', mot_de_passe: PASSWORD });
  assert.equal(res.status, 201);
  assert.equal(res.body.data.user.role, 'PRODUCTEUR');
  assert.equal(res.body.data.user.telephone, '0123456789', 'le numéro est normalisé');
  assert.equal(res.body.data.user.email, null);
  assert.match(cookieOf(res), /HttpOnly/i);
  assert.match(cookieOf(res), /SameSite=Lax/i);
  assert.ok(!JSON.stringify(res.body).includes('mot_de_passe_hash'), 'le hash ne sort jamais de l’API');

  const [[row]] = await pool.query('SELECT mot_de_passe_hash FROM utilisateur WHERE telephone = ?', ['0123456789']);
  assert.notEqual(row.mot_de_passe_hash, PASSWORD, 'le mot de passe n’est pas stocké en clair');
  assert.match(row.mot_de_passe_hash, /^\$2[aby]\$/, 'hash bcrypt');
});

test('inscription : données invalides refusées côté serveur', async () => {
  const bad = [
    { nom: 'A', telephone: '0123456780', mot_de_passe: PASSWORD }, // nom trop court
    { nom: 'Ok Nom', telephone: 'abc', mot_de_passe: PASSWORD }, // téléphone invalide
    { nom: 'Ok Nom', telephone: '0123456781', mot_de_passe: 'court1' }, // mot de passe trop court
    { nom: 'Ok Nom', telephone: '0123456782', mot_de_passe: 'sanschiffres' }, // pas de chiffre
    { nom: 'Ok Nom', telephone: '0123456783', email: 'pas-un-email', mot_de_passe: PASSWORD },
  ];
  for (const body of bad) {
    const res = await request(app).post('/api/auth/register').set(HEADER).send(body);
    assert.equal(res.status, 400, JSON.stringify(body));
    assert.equal(res.body.error.code, 'DONNEES_INVALIDES');
  }
});

test('inscription : un champ "role" envoyé est refusé et aucun compte AGENT n’est créé', async () => {
  const res = await request(app)
    .post('/api/auth/register')
    .set(HEADER)
    .send({ nom: 'Pirate', telephone: '0199999999', mot_de_passe: PASSWORD, role: 'AGENT' });
  assert.equal(res.status, 400);
  const [rows] = await pool.query('SELECT id_utilisateur FROM utilisateur WHERE telephone = ?', ['0199999999']);
  assert.equal(rows.length, 0);
});

test('unicité du téléphone : doublon refusé, même écrit avec d’autres séparateurs', async () => {
  const first = await request(app)
    .post('/api/auth/register')
    .set(HEADER)
    .send({ nom: 'Premier', telephone: '0155555555', mot_de_passe: PASSWORD });
  assert.equal(first.status, 201);
  for (const tel of ['0155555555', '01 55 55 55 55', '01.55.55.55.55']) {
    const res = await request(app)
      .post('/api/auth/register')
      .set(HEADER)
      .send({ nom: 'Second', telephone: tel, mot_de_passe: PASSWORD });
    assert.equal(res.status, 409, tel);
    assert.equal(res.body.error.code, 'TELEPHONE_DEJA_UTILISE');
  }
});

test('connexion valide puis /me', async () => {
  const u = await createUser({ telephone: '0166666666' });
  const agent = await loginAs(app, u);
  const me = await agent.get('/api/auth/me');
  assert.equal(me.status, 200);
  assert.equal(me.body.data.user.telephone, '0166666666');
});

test('identifiants incorrects refusés, avec le même message pour numéro inconnu et mauvais mot de passe', async () => {
  await createUser({ telephone: '0177777777' });
  const wrongPwd = await request(app).post('/api/auth/login').set(HEADER).send({ telephone: '0177777777', mot_de_passe: 'Mauvais123' });
  const unknown = await request(app).post('/api/auth/login').set(HEADER).send({ telephone: '0188888888', mot_de_passe: 'Mauvais123' });
  assert.equal(wrongPwd.status, 401);
  assert.equal(unknown.status, 401);
  assert.equal(wrongPwd.body.error.code, 'IDENTIFIANTS_INCORRECTS');
  assert.equal(wrongPwd.body.error.message, unknown.body.error.message, 'ne révèle pas si le compte existe');
  assert.ok(!cookieOf(wrongPwd).includes(env.jwtSecret));
});

test('tentative d’injection SQL dans le formulaire de connexion : refusée', async () => {
  const res = await request(app)
    .post('/api/auth/login')
    .set(HEADER)
    .send({ telephone: "' OR '1'='1", mot_de_passe: "' OR '1'='1" });
  assert.equal(res.status, 400);
});

test('routes privées : 401 sans authentification', async () => {
  for (const url of ['/api/auth/me', '/api/diagnostics', '/api/dashboard/producer', '/api/dashboard/agent', '/api/agent/diagnostics', '/api/recommendations']) {
    const res = await request(app).get(url);
    assert.equal(res.status, 401, url);
    assert.equal(res.body.error.code, 'NON_AUTHENTIFIE');
  }
});

test('limitation des tentatives de connexion : 429 après 5 échecs, même avec le bon mot de passe ensuite', async () => {
  await createUser({ telephone: '0133333333' });
  for (let i = 0; i < 5; i++) {
    const r = await request(app).post('/api/auth/login').set(HEADER).send({ telephone: '0133333333', mot_de_passe: 'Faux12345' });
    assert.equal(r.status, 401, `tentative ${i + 1}`);
  }
  const blocked = await request(app).post('/api/auth/login').set(HEADER).send({ telephone: '0133333333', mot_de_passe: PASSWORD });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.error.code, 'TROP_DE_TENTATIVES');
});

test('déconnexion : le cookie est effacé et la session n’est plus valable', async () => {
  const u = await createUser({ telephone: '0144444444' });
  const agent = await loginAs(app, u);
  const out = await agent.post('/api/auth/logout');
  assert.equal(out.status, 200);
  const me = await agent.get('/api/auth/me');
  assert.equal(me.status, 401);
});

test('requête qui modifie des données sans l’en-tête de sécurité : 403', async () => {
  const res = await request(app).post('/api/auth/login').send({ telephone: '0166666666', mot_de_passe: PASSWORD });
  assert.equal(res.status, 403);
  assert.equal(res.body.error.code, 'EN_TETE_REQUIS');
});

test('compte désactivé : connexion refusée et session existante invalidée', async () => {
  const u = await createUser({ telephone: '0122222222' });
  const agent = await loginAs(app, u);
  await pool.query('UPDATE utilisateur SET actif = 0 WHERE id_utilisateur = ?', [u.id]);
  const me = await agent.get('/api/auth/me');
  assert.equal(me.status, 401);
  const login = await request(app).post('/api/auth/login').set(HEADER).send({ telephone: u.telephone, mot_de_passe: u.password });
  assert.equal(login.status, 401);
  assert.equal(login.body.error.code, 'IDENTIFIANTS_INCORRECTS');
});

test('session expirée : message dédié (SESSION_EXPIREE)', async () => {
  const u = await createUser({ telephone: '0111111110' });
  const expired = jwt.sign({ sub: u.id }, env.jwtSecret, { expiresIn: -10 });
  const res = await request(app).get('/api/auth/me').set('Cookie', `coopagri_token=${expired}`);
  assert.equal(res.status, 401);
  assert.equal(res.body.error.code, 'SESSION_EXPIREE');
});

test('jeton falsifié (mauvaise signature) refusé', async () => {
  const u = await createUser({ telephone: '0111111111' });
  const forged = jwt.sign({ sub: u.id }, 'une-autre-cle-secrete-0123456789abcdef');
  const res = await request(app).get('/api/auth/me').set('Cookie', `coopagri_token=${forged}`);
  assert.equal(res.status, 401);
});

test('origine CORS non autorisée : aucun en-tête CORS renvoyé', async () => {
  const bad = await request(app).get('/api/health').set('Origin', 'http://site-malveillant.example');
  assert.equal(bad.headers['access-control-allow-origin'], undefined);
  const good = await request(app).get('/api/health').set('Origin', env.frontendOrigins[0]);
  assert.equal(good.headers['access-control-allow-origin'], env.frontendOrigins[0]);
});
