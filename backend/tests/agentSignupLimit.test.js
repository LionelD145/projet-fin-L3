import './setupEnv.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { pool } from '../src/config/db.js';
import { resetDb, closeAll, HEADER, PASSWORD } from './helpers.js';

// Application PROPRE à ce fichier : ses compteurs de limitation ne se mélangent pas à ceux des autres tests.
const app = createApp();
before(resetDb);
after(closeAll);

const signup = (n, body = {}) =>
  request(app).post('/api/auth/register-agent').set(HEADER).send({ nom: `Agent ${n}`, telephone: `06000000${String(n).padStart(2, '0')}`, mot_de_passe: PASSWORD, ...body });

test('demandes d’agents : les demandes refusées (données invalides) ne consomment pas le quota', async () => {
  for (let i = 0; i < 8; i++) assert.equal((await signup(90 + i, { mot_de_passe: 'court' })).status, 400);
  assert.equal((await signup(1)).status, 201, 'une demande valide passe encore');
});

test('demandes d’agents : au-delà de 5 demandes acceptées par heure et par IP, la 6e est bloquée (429) et aucun compte n’est créé', async () => {
  for (let i = 2; i <= 5; i++) assert.equal((await signup(i)).status, 201, `demande ${i}`);
  const blocked = await signup(6);
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.error.code, 'TROP_DE_DEMANDES');
  const [[{ n }]] = await pool.query("SELECT COUNT(*) AS n FROM utilisateur WHERE role = 'AGENT'");
  assert.equal(n, 5, 'la 6e demande n’a créé aucun compte');
});

test('le blocage des demandes d’agents ne touche pas l’inscription des producteurs ni la connexion', async () => {
  const prod = await request(app).post('/api/auth/register').set(HEADER).send({ nom: 'Prod Libre', telephone: '0600000077', mot_de_passe: PASSWORD });
  assert.equal(prod.status, 201);
  const login = await request(app).post('/api/auth/login').set(HEADER).send({ telephone: '0600000077', mot_de_passe: PASSWORD });
  assert.equal(login.status, 200);
});
