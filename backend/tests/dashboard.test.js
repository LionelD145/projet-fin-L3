import './setupEnv.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { pool } from '../src/config/db.js';
import { resetDb, closeAll, createUser, loginAs } from './helpers.js';

const app = createApp();
let p1, p2, ag, c1, c2, cAgent;

async function diag(userId, etat, resultat, joursAvant = 0) {
  await pool.query(
    'INSERT INTO diagnostic (id_utilisateur, chemin_image, etat_traitement, resultat, date_heure) VALUES (?, ?, ?, ?, UTC_TIMESTAMP() - INTERVAL ? DAY)',
    [userId, 'x.jpg', etat, resultat, joursAvant]
  );
}

before(async () => {
  await resetDb();
  p1 = await createUser({ nom: 'P1', telephone: '0180000001' });
  p2 = await createUser({ nom: 'P2', telephone: '0180000002' });
  ag = await createUser({ nom: 'Ag', telephone: '0180000003', role: 'AGENT' });
  [c1, c2, cAgent] = await Promise.all([loginAs(app, p1), loginAs(app, p2), loginAs(app, ag)]);
});
after(closeAll);

test('tableaux de bord vides : zéros et aucune alerte inventée', async () => {
  const prod = await c1.get('/api/dashboard/producer');
  assert.equal(prod.status, 200);
  assert.equal(prod.body.data.total_diagnostics, 0);
  assert.deepEqual(prod.body.data.diagnostics_recents, []);
  assert.equal(prod.body.data.dernier_resultat, null);
  const agent = await cAgent.get('/api/dashboard/agent');
  assert.equal(agent.status, 200);
  assert.deepEqual(agent.body.data.alertes, []);
  assert.deepEqual(agent.body.data.diagnostics_a_suivre_recents, []);
});

test('tableau de bord producteur : indicateurs calculés, uniquement sur SES diagnostics', async () => {
  await diag(p1.id, 'completed', 'suspicion_swollen_shoot');
  await diag(p1.id, 'completed', 'sain_selon_modele');
  await diag(p1.id, 'completed', 'indetermine');
  await diag(p1.id, 'processing', null);
  await diag(p1.id, 'error', null);
  await diag(p2.id, 'completed', 'suspicion_swollen_shoot'); // appartient à un autre producteur
  await pool.query("INSERT INTO traitement (titre, description, source_reference, date_validation, statut_validation) VALUES ('V', 'd', 's', '2026-01-01', 'validee'), ('B', 'd', NULL, NULL, 'brouillon')");

  const res = await c1.get('/api/dashboard/producer');
  const d = res.body.data;
  assert.equal(d.total_diagnostics, 5);
  assert.equal(d.en_cours, 1);
  assert.equal(d.erreurs, 1);
  assert.deepEqual(d.par_resultat, { suspicion_swollen_shoot: 1, sain_selon_modele: 1, indetermine: 1 });
  assert.equal(d.diagnostics_recents.length, 5);
  assert.equal(d.fiches_validees_disponibles, 1, 'les brouillons ne comptent pas');
  assert.ok(d.dernier_resultat);

  const other = await c2.get('/api/dashboard/producer');
  assert.equal(other.body.data.total_diagnostics, 1);
});

test('tableau de bord agent : alertes calculées à partir des données (7 derniers jours)', async () => {
  await diag(p1.id, 'completed', 'suspicion_swollen_shoot', 30); // ancien : compté dans le total, pas dans les 7 jours
  const res = await cAgent.get('/api/dashboard/agent');
  assert.equal(res.status, 200);
  const d = res.body.data;
  assert.deepEqual(d.a_suivre, { suspicions: 3, indetermines: 1, erreurs: 1 });
  assert.deepEqual(d.sur_7_jours, { suspicions: 2, indetermines: 1, erreurs: 1 });
  const types = d.alertes.map((a) => a.type).sort();
  assert.deepEqual(types, ['erreur', 'indetermine', 'suspicion']);
  const susp = d.alertes.find((a) => a.type === 'suspicion');
  assert.equal(susp.nombre, 2);
  assert.match(susp.message, /2 diagnostic/);
  assert.ok(d.diagnostics_a_suivre_recents.length > 0);
  assert.ok(d.diagnostics_a_suivre_recents.every((x) => x.resultat !== 'sain_selon_modele'));
});

test('pagination de la liste de suivi de l’agent', async () => {
  const page = await cAgent.get('/api/agent/diagnostics?limit=2&page=1');
  assert.equal(page.body.data.length, 2);
  assert.equal(page.body.pagination.total, 5);
  assert.equal(page.body.pagination.totalPages, 3);
  const last = await cAgent.get('/api/agent/diagnostics?limit=2&page=3');
  assert.equal(last.body.data.length, 1);
});
