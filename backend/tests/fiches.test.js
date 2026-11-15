import './setupEnv.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/app.js';
import { pool } from '../src/config/db.js';
import {
  resetDb,
  closeAll,
  createUser,
  loginAs,
  upload,
  waitForDiagnostic,
  jpegBytes,
  startMockProvider,
  useMockProvider,
} from './helpers.js';
import { MAX_RECOMMANDATIONS } from '../src/services/diagnosticService.js';

// Vérifie le système de recommandation de bout en bout :
//  - gestion des fiches par l'administrateur (création, modification, validation, retrait) ;
//  - pertinence des conseils rattachés à un diagnostic (maladie, priorité, plafond) ;
//  - conseils affichés sur le tableau de bord du producteur.

const app = createApp();
let mock;
let adminClient, producerClient, agentClient, producer;
let idSwollen, idAutre;
let compteur = 0;

async function makeDiagnostic() {
  mock.state.behavior = 'swollen';
  const r = await upload(producerClient, jpegBytes(300 + compteur++));
  return waitForDiagnostic(producerClient, r.body.data.diagnostic.id);
}

async function createFiche(payload) {
  return adminClient.post('/api/admin/fiches').send({
    categorie: 'information',
    priorite: 1,
    ...payload,
  });
}

before(async () => {
  await resetDb();
  mock = await startMockProvider();
  useMockProvider(mock);

  await createUser({ nom: 'Admin Fiches', telephone: '0160000001', role: 'ADMIN' });
  producer = await createUser({ nom: 'Producteur Fiches', telephone: '0160000002' });
  await createUser({ nom: 'Agent Fiches', telephone: '0160000003', role: 'AGENT' });

  [adminClient, producerClient, agentClient] = await Promise.all([
    loginAs(app, { telephone: '0160000001', password: 'Motdepasse1' }),
    loginAs(app, producer),
    loginAs(app, { telephone: '0160000003', password: 'Motdepasse1' }),
  ]);

  const [[m]] = await pool.query("SELECT id_maladie FROM maladie WHERE nom = 'Swollen shoot du cacaoyer'");
  idSwollen = m.id_maladie;
  const [autre] = await pool.query("INSERT INTO maladie (nom) VALUES ('Anthracnose (maladie de test)')");
  idAutre = autre.insertId;
});

after(async () => {
  await mock.close();
  await closeAll();
});

// ---------------------------------------------------------------- droits

test('gestion des fiches réservée à l’administrateur', async () => {
  assert.equal((await producerClient.get('/api/admin/fiches')).status, 403);
  assert.equal((await agentClient.get('/api/admin/fiches')).status, 403);
  assert.equal((await producerClient.post('/api/admin/fiches').send({ titre: 'x' })).status, 403);
  assert.equal((await agentClient.post('/api/admin/fiches').send({ titre: 'x' })).status, 403);
  assert.equal((await adminClient.get('/api/admin/fiches')).status, 200);
  assert.equal((await adminClient.get('/api/admin/maladies')).status, 200);
});

test('l’administrateur garde son périmètre : toujours aucun accès aux diagnostics', async () => {
  assert.equal((await adminClient.get('/api/diagnostics')).status, 403);
  assert.equal((await adminClient.get('/api/recommendations')).status, 403);
});

// ---------------------------------------------------------------- CRUD

test('création d’un brouillon : visible par l’administrateur, invisible pour le producteur', async () => {
  const res = await createFiche({
    titre: 'Brouillon de test',
    description: 'Description suffisamment longue pour être acceptée.',
    categorie: 'surveillance',
    priorite: 2,
  });
  assert.equal(res.status, 201);
  const fiche = res.body.data.fiche;
  assert.equal(fiche.statut_validation, 'brouillon');
  assert.equal(fiche.categorie, 'surveillance');
  assert.equal(fiche.priorite, 2);
  assert.ok(fiche.date_creation, 'date de création renvoyée');

  const list = await adminClient.get('/api/admin/fiches');
  assert.equal(list.status, 200);
  assert.ok(list.body.data.some((f) => f.titre === 'Brouillon de test'));

  const coteProducteur = await producerClient.get('/api/recommendations');
  assert.ok(!coteProducteur.body.data.some((f) => f.titre === 'Brouillon de test'));

  const d = await makeDiagnostic();
  assert.ok(!d.recommandations.some((r) => r.fiche.titre === 'Brouillon de test'));
});

test('une fiche ne peut pas être validée sans source ni date de validation', async () => {
  const cree = await createFiche({ titre: 'Fiche sans source', description: 'Description de test suffisamment longue.' });
  const refus = await adminClient.post(`/api/admin/fiches/${cree.body.data.fiche.id}/decision`).send({ action: 'valider' });
  assert.equal(refus.status, 400);
  assert.equal(refus.body.error.code, 'FICHE_INCOMPLETE');
  assert.ok(refus.body.error.details.source_reference);
  assert.ok(refus.body.error.details.date_validation);

  const direct = await createFiche({
    titre: 'Fiche validée sans source',
    description: 'Description de test suffisamment longue.',
    statut_validation: 'validee',
  });
  assert.equal(direct.status, 400);
  assert.equal(direct.body.error.code, 'FICHE_INCOMPLETE');
});

test('création directe d’une fiche validée complète : publiée avec maladie, catégorie et priorité', async () => {
  const res = await createFiche({
    titre: 'Fiche publiée de test',
    description: 'Consigne de test, sans valeur agronomique.',
    precautions: 'Précaution de test.',
    categorie: 'action',
    priorite: 3,
    id_maladie: idSwollen,
    source_reference: 'Source de test',
    date_validation: '2026-02-10',
    statut_validation: 'validee',
  });
  assert.equal(res.status, 201);
  const fiche = res.body.data.fiche;
  assert.equal(fiche.statut_validation, 'validee');
  assert.equal(fiche.maladie, 'Swollen shoot du cacaoyer');
  assert.equal(fiche.maladie_id, idSwollen);

  const coteProducteur = await producerClient.get('/api/recommendations');
  const publiee = coteProducteur.body.data.find((f) => f.titre === 'Fiche publiée de test');
  assert.ok(publiee, 'une fiche validée est visible par le producteur');
  assert.equal(publiee.source_reference, 'Source de test');
  assert.equal(publiee.priorite, 3);
});

test('modification d’une fiche : champs acceptés, statut refusé (la validation passe par une décision)', async () => {
  const cree = await createFiche({ titre: 'Fiche à modifier', description: 'Description initiale suffisamment longue.' });
  const id = cree.body.data.fiche.id;

  const modif = await adminClient.patch(`/api/admin/fiches/${id}`).send({
    titre: 'Fiche modifiée',
    priorite: 3,
    categorie: 'prevention',
  });
  assert.equal(modif.status, 200);
  assert.equal(modif.body.data.fiche.titre, 'Fiche modifiée');
  assert.equal(modif.body.data.fiche.priorite, 3);
  assert.equal(modif.body.data.fiche.categorie, 'prevention');
  assert.equal(modif.body.data.fiche.statut_validation, 'brouillon', 'le statut ne change pas par une modification');

  const viaStatut = await adminClient.patch(`/api/admin/fiches/${id}`).send({ statut_validation: 'validee' });
  assert.equal(viaStatut.status, 400, 'le statut est refusé dans une modification de contenu');

  const inconnue = await adminClient.patch('/api/admin/fiches/999999').send({ titre: 'Aucune' });
  assert.equal(inconnue.status, 404);
});

test('données de fiche refusées : catégorie, priorité, maladie, titre et dates', async () => {
  const base = { titre: 'Fiche de test valide', description: 'Description de test suffisamment longue.' };
  assert.equal((await createFiche({ ...base, categorie: 'traitement' })).status, 400);
  assert.equal((await createFiche({ ...base, priorite: 4 })).status, 400);
  assert.equal((await createFiche({ ...base, priorite: 0 })).status, 400);
  assert.equal((await createFiche({ ...base, titre: 'abc' })).status, 400);
  assert.equal((await createFiche({ ...base, description: 'court' })).status, 400);
  const maladie = await createFiche({ ...base, id_maladie: 99999 });
  assert.equal(maladie.status, 400);
  assert.equal(maladie.body.error.code, 'MALADIE_INTROUVABLE');
  const date = await createFiche({ ...base, date_validation: '2026-02-31' });
  assert.equal(date.status, 400);
  assert.equal((await createFiche({ ...base, statut_validation: 'retiree' })).status, 400, 'on ne crée pas une fiche déjà retirée');
});

test('décisions : valider, retirer, remettre en brouillon, avec transitions contrôlées', async () => {
  const cree = await createFiche({
    titre: 'Fiche à publier puis retirer',
    description: 'Description de test suffisamment longue.',
    categorie: 'surveillance',
  });
  const id = cree.body.data.fiche.id;
  const decide = (action) => adminClient.post(`/api/admin/fiches/${id}/decision`).send({ action });

  assert.equal((await decide('retirer')).status, 409, 'un brouillon ne peut pas être retiré');

  await adminClient.patch(`/api/admin/fiches/${id}`).send({ source_reference: 'Référence', date_validation: '2026-03-01' });
  const valide = await decide('valider');
  assert.equal(valide.status, 200);
  assert.equal(valide.body.data.fiche.statut_validation, 'validee');

  const retire = await decide('retirer');
  assert.equal(retire.status, 200);
  assert.equal(retire.body.data.fiche.statut_validation, 'retiree');
  assert.ok(!(await producerClient.get('/api/recommendations')).body.data.some((f) => f.titre === 'Fiche à publier puis retirer'));

  assert.equal((await decide('brouillon')).status, 200);
  assert.equal((await adminClient.get(`/api/admin/fiches/${id}`)).body.data.fiche.statut_validation, 'brouillon');
  assert.equal((await decide('bidon')).status, 400);
});

// ---------------------------------------------------------------- pertinence

test('classement : fiche de la maladie d’abord, puis priorité ; une fiche d’une autre maladie n’est jamais rattachée', async () => {
  await createFiche({
    titre: 'AUTRE-MALADIE',
    description: 'Fiche visant une maladie qui ne correspond pas au diagnostic.',
    categorie: 'action',
    priorite: 3,
    id_maladie: idAutre,
    source_reference: 'Source',
    date_validation: '2026-01-01',
    statut_validation: 'validee',
  });
  await createFiche({
    titre: 'SPECIFIQUE-P1',
    description: 'Fiche propre au swollen shoot, priorité 1.',
    categorie: 'information',
    priorite: 1,
    id_maladie: idSwollen,
    source_reference: 'Source',
    date_validation: '2026-01-02',
    statut_validation: 'validee',
  });
  await createFiche({
    titre: 'GENERAL-P3',
    description: 'Conseil général, priorité 3.',
    categorie: 'action',
    priorite: 3,
    source_reference: 'Source',
    date_validation: '2026-01-03',
    statut_validation: 'validee',
  });
  await createFiche({
    titre: 'GENERAL-P1',
    description: 'Conseil général, priorité 1.',
    categorie: 'information',
    priorite: 1,
    source_reference: 'Source',
    date_validation: '2026-01-04',
    statut_validation: 'validee',
  });

  const d = await makeDiagnostic();
  assert.equal(d.resultat, 'suspicion_swollen_shoot');
  const titres = d.recommandations.map((r) => r.fiche.titre);
  assert.ok(!titres.includes('AUTRE-MALADIE'), 'une fiche d’une autre maladie n’est pas rattachée');
  const iSpec = titres.indexOf('SPECIFIQUE-P1');
  const iGen3 = titres.indexOf('GENERAL-P3');
  const iGen1 = titres.indexOf('GENERAL-P1');
  assert.ok(iSpec >= 0 && iGen3 >= 0 && iGen1 >= 0, `fiches attendues manquantes : ${titres.join(', ')}`);
  assert.ok(iSpec < iGen3, 'la fiche de la maladie passe avant un conseil général plus prioritaire');
  assert.ok(iGen3 < iGen1, 'à spécificité égale, la priorité décide');
  assert.equal(d.recommandations[0].ordre, 1);
  assert.match(d.recommandations[0].motif, /Swollen shoot/);
  assert.ok(titres.every((t) => t !== 'Brouillon de test'));
});

test('un diagnostic rattache au plus MAX_RECOMMANDATIONS conseils', async () => {
  const [[{ n }]] = await pool.query("SELECT COUNT(*) AS n FROM traitement WHERE statut_validation = 'validee'");
  assert.ok(Number(n) < MAX_RECOMMANDATIONS, 'état de départ du test : moins que le plafond');
  for (let i = 0; i < 8; i += 1) {
    await createFiche({
      titre: `PLAFOND-${i}`,
      description: `Conseil général numéro ${i} de test.`,
      categorie: 'information',
      priorite: 1,
      source_reference: 'Source',
      date_validation: '2026-01-05',
      statut_validation: 'validee',
    });
  }
  const d = await makeDiagnostic();
  assert.equal(d.recommandations.length, MAX_RECOMMANDATIONS);
  const ordres = d.recommandations.map((r) => r.ordre);
  assert.deepEqual(ordres, Array.from({ length: MAX_RECOMMANDATIONS }, (_, i) => i + 1));
});

test('retirer une fiche la fait disparaître immédiatement du diagnostic déjà affiché', async () => {
  const d = await makeDiagnostic();
  const cible = d.recommandations[0];
  await adminClient.post(`/api/admin/fiches/${cible.fiche.id}/decision`).send({ action: 'retirer' });
  const detail = await producerClient.get(`/api/diagnostics/${d.id}`);
  const titres = detail.body.data.diagnostic.recommandations.map((r) => r.fiche.titre);
  assert.ok(!titres.includes(cible.fiche.titre));
});

test('tableau de bord producteur : conseils tirés de son dernier diagnostic avec suspicion', async () => {
  const d = await makeDiagnostic();
  const res = await producerClient.get('/api/dashboard/producer');
  assert.equal(res.status, 200);
  const conseils = res.body.data.conseils;
  assert.equal(conseils.motif, 'suspicion');
  assert.equal(conseils.diagnostic_id, d.id);
  assert.ok(conseils.fiches.length > 0);
  assert.ok(conseils.fiches.length <= MAX_RECOMMANDATIONS);
  assert.ok('categorie' in conseils.fiches[0] && 'priorite' in conseils.fiches[0]);
});

test('tableau de bord sans suspicion : uniquement des conseils généraux de prévention', async () => {
  await createFiche({
    titre: 'PREVENTION-GENERALE',
    description: 'Conseil général de prévention, sans lien avec une maladie précise.',
    categorie: 'prevention',
    priorite: 1,
    source_reference: 'Source de test',
    date_validation: '2026-01-06',
    statut_validation: 'validee',
  });
  const autreProducteur = await createUser({ nom: 'Sans suspicion', telephone: '0160000004' });
  const client = await loginAs(app, autreProducteur);
  const res = await client.get('/api/dashboard/producer');
  const conseils = res.body.data.conseils;
  assert.equal(conseils.motif, 'prevention');
  assert.equal(conseils.diagnostic_id, null);
  assert.ok(conseils.fiches.length > 0);
  assert.ok(conseils.fiches.every((f) => f.maladie_id === null && f.categorie === 'prevention'));
});

// ---------------------------------------------------------------- synthèse

test('synthèse des fiches : compteurs cohérents avec la base', async () => {
  const res = await adminClient.get('/api/admin/fiches/summary');
  assert.equal(res.status, 200);
  const [[attendu]] = await pool.query(`
    SELECT COALESCE(SUM(statut_validation = 'validee'), 0) AS v,
           COALESCE(SUM(statut_validation = 'brouillon'), 0) AS b,
           COALESCE(SUM(statut_validation = 'retiree'), 0) AS r
      FROM traitement`);
  assert.equal(res.body.data.fiches_validees, Number(attendu.v));
  assert.equal(res.body.data.fiches_brouillon, Number(attendu.b));
  assert.equal(res.body.data.fiches_retirees, Number(attendu.r));

  const liste = await adminClient.get('/api/admin/fiches?statut=brouillon&limit=50');
  assert.ok(liste.body.data.every((f) => f.statut_validation === 'brouillon'));
  const recherche = await adminClient.get('/api/admin/fiches?q=PLAFOND');
  assert.ok(recherche.body.data.length >= 1);
  assert.equal((await adminClient.get('/api/admin/fiches?statut=nimporte')).status, 400);
});
