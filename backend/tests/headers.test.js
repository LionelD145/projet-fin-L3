import './setupEnv.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { resetDb, closeAll } from './helpers.js';

const app = createApp();

before(resetDb);
after(closeAll);

test('en-têtes de sécurité : politique stricte, avec "blob:" autorisé pour les images (aperçu avant envoi)', async () => {
  const res = await request(app).get('/api/health');
  const csp = res.headers['content-security-policy'];
  assert.ok(csp, 'une politique de sécurité du contenu est envoyée');
  assert.match(csp, /default-src 'self'/);
  assert.match(csp, /img-src 'self' data: blob:/, 'l’aperçu local de la photo doit rester possible');
  assert.match(csp, /script-src 'self'/, 'aucun script externe ou en ligne autorisé');
  assert.equal(res.headers['x-content-type-options'], 'nosniff');
  assert.equal(res.headers['x-powered-by'], undefined, 'la technologie du serveur n’est pas annoncée');
});
