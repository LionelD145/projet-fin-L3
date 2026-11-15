import './setupEnv.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { pool } from '../src/config/db.js';
import { resetDb, closeAll, createUser, loginAs, upload, waitForDiagnostic, jpegBytes, startMockProvider, useMockProvider } from './helpers.js';

const app = createApp();
let mock, producer, agent;

// Crée un diagnostic via le vrai parcours (faux fournisseur) avec le comportement demandé.
let counter = 0;
async function makeDiagnostic(behavior) {
  mock.state.behavior = behavior;
  const r = await upload(producer, jpegBytes(100 + counter++));
  return waitForDiagnostic(producer, r.body.data.diagnostic.id);
}
async function addFiche(fields) {
  const f = { titre: 'Fiche', description: 'Texte de test', precautions: null, source: null, date: null, statut: 'brouillon', ...fields };
  const [r] = await pool.query(
    'INSERT INTO traitement (titre, description, precautions, source_reference, date_validation, statut_validation) VALUES (?, ?, ?, ?, ?, ?)',
    [f.titre, f.description, f.precautions, f.source, f.date, f.statut]
  );
  return r.insertId;
}

before(async () => {
  await resetDb();
  mock = await startMockProvider();
  useMockProvider(mock);
  producer = await loginAs(app, await createUser({ telephone: '0170000001' }));
  agent = await loginAs(app, await createUser({ telephone: '0170000002', role: 'AGENT' }));
});
after(async () => {
  await mock.close();
  await closeAll();
});

test('aucune fiche existante : liste vide et diagnostic sans recommandation (état vide)', async () => {
  const list = await producer.get('/api/recommendations');
  assert.equal(list.status, 200);
  assert.deepEqual(list.body.data, []);
  const d = await makeDiagnostic('swollen');
  assert.equal(d.resultat, 'suspicion_swollen_shoot');
  assert.deepEqual(d.recommandations, []);
});

test('une fiche en brouillon ou retirée n’est jamais affichée au producteur', async () => {
  await addFiche({ titre: 'Brouillon', statut: 'brouillon' });
  await addFiche({ titre: 'Retirée', statut: 'retiree', source: 'Source X', date: '2026-01-01' });
  const d = await makeDiagnostic('swollen');
  assert.deepEqual(d.recommandations, []);
  const list = await producer.get('/api/recommendations');
  assert.deepEqual(list.body.data, []);
  const viaRoute = await producer.get(`/api/diagnostics/${d.id}/recommendations`);
  assert.deepEqual(viaRoute.body.data, []);
  const [[{ n }]] = await pool.query('SELECT COUNT(*) AS n FROM recommandation');
  assert.equal(Number(n), 0, 'aucune fiche non validée n’est rattachée');
});

test('une fiche validée s’affiche avec sa source, sa date de validation et ses précautions', async () => {
  await addFiche({
    titre: 'Fiche validée de test',
    description: 'Description de test',
    precautions: 'Précautions de test',
    source: 'Document de référence de test',
    date: '2026-03-15',
    statut: 'validee',
  });
  const d = await makeDiagnostic('swollen');
  assert.equal(d.recommandations.length, 1);
  const fiche = d.recommandations[0].fiche;
  assert.equal(fiche.titre, 'Fiche validée de test');
  assert.equal(fiche.source_reference, 'Document de référence de test');
  assert.match(String(fiche.date_validation), /2026-03-15/);
  assert.equal(fiche.precautions, 'Précautions de test');
  assert.equal(fiche.statut_validation, 'validee');
  assert.equal(d.recommandations[0].ordre, 1);

  const viaRoute = await producer.get(`/api/diagnostics/${d.id}/recommendations`);
  assert.equal(viaRoute.body.data.length, 1);

  const list = await producer.get('/api/recommendations');
  assert.deepEqual(list.body.data.map((f) => f.titre), ['Fiche validée de test']);
});

test('une fiche validée après coup est rattachée à un ancien diagnostic "suspicion" à sa prochaine consultation', async () => {
  const [[{ n }]] = await pool.query("SELECT COUNT(*) AS n FROM traitement WHERE statut_validation = 'validee'");
  assert.equal(Number(n), 1);
  const d = await makeDiagnostic('swollen');
  await addFiche({ titre: 'Seconde fiche validée', source: 'Source B', date: '2026-04-01', statut: 'validee' });
  const detail = await producer.get(`/api/diagnostics/${d.id}`);
  assert.deepEqual(
    detail.body.data.diagnostic.recommandations.map((r) => r.fiche.titre),
    ['Fiche validée de test', 'Seconde fiche validée']
  );
  assert.deepEqual(detail.body.data.diagnostic.recommandations.map((r) => r.ordre), [1, 2]);
});

test('pas de recommandation pour un résultat "sain selon le modèle" ou "indéterminé", même si des fiches validées existent', async () => {
  for (const behavior of ['healthy', 'lowscore']) {
    const d = await makeDiagnostic(behavior);
    assert.notEqual(d.resultat, 'suspicion_swollen_shoot');
    assert.deepEqual(d.recommandations, [], behavior);
    const viaRoute = await producer.get(`/api/diagnostics/${d.id}/recommendations`);
    assert.deepEqual(viaRoute.body.data, [], behavior);
  }
});

test('une fiche retirée après avoir été affichée disparaît immédiatement', async () => {
  const d = await makeDiagnostic('swollen');
  assert.ok(d.recommandations.length >= 1);
  await pool.query("UPDATE traitement SET statut_validation = 'retiree' WHERE titre = 'Seconde fiche validée'");
  const after = await producer.get(`/api/diagnostics/${d.id}`);
  const titres = after.body.data.diagnostic.recommandations.map((r) => r.fiche.titre);
  assert.ok(!titres.includes('Seconde fiche validée'));
  assert.ok(titres.includes('Fiche validée de test'));
});

test('l’agent consulte toutes les fiches avec source, statut et date de validation, et peut filtrer', async () => {
  const all = await agent.get('/api/recommendations');
  assert.equal(all.status, 200);
  const statuts = new Set(all.body.data.map((f) => f.statut_validation));
  assert.deepEqual([...statuts].sort(), ['brouillon', 'retiree', 'validee']);
  const validee = all.body.data.find((f) => f.titre === 'Fiche validée de test');
  assert.equal(validee.source_reference, 'Document de référence de test');
  assert.ok(validee.date_validation);

  const brouillons = await agent.get('/api/recommendations?statut=brouillon');
  assert.ok(brouillons.body.data.length >= 1);
  assert.ok(brouillons.body.data.every((f) => f.statut_validation === 'brouillon'));
  assert.equal((await agent.get('/api/recommendations?statut=bidon')).status, 400);
});

test('le producteur ne peut pas obtenir les brouillons en forçant le filtre', async () => {
  const res = await producer.get('/api/recommendations?statut=brouillon');
  assert.equal(res.status, 200);
  assert.ok(res.body.data.every((f) => f.statut_validation === 'validee'));
});
