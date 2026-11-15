// Vérifie directement la base (clés étrangères, contraintes, règles de suppression, requêtes principales).
import './setupEnv.js';
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { pool } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { resetDb, closeAll, createUser } from './helpers.js';

before(resetDb);
after(closeAll);

// Vérifie qu'une requête est refusée par la base, avec le code d'erreur MySQL ou le texte attendu.
const rejects = (promise, expected) =>
  assert.rejects(promise, (err) => {
    const ok =
      expected instanceof RegExp
        ? expected.test(`${err.code} ${err.message}`)
        : err.code === expected || String(err.message).includes(expected);
    assert.ok(ok, `erreur inattendue : ${err.code} ${err.message}`);
    return true;
  });

test('les 5 tables du modèle du mémoire existent, et seulement elles', async () => {
  const [rows] = await pool.query(
    'SELECT table_name AS t FROM information_schema.tables WHERE table_schema = ? ORDER BY table_name',
    [env.db.database]
  );
  assert.deepEqual(rows.map((r) => r.t ?? r.TABLE_NAME), ['diagnostic', 'maladie', 'recommandation', 'traitement', 'utilisateur']);
});

test('colonnes exigées par le mémoire présentes', async () => {
  const expected = {
    utilisateur: ['id_utilisateur', 'nom', 'telephone', 'email', 'mot_de_passe_hash', 'role', 'date_creation', 'actif', 'statut_validation', 'date_decision', 'decide_par'],
    maladie: ['id_maladie', 'nom', 'description', 'statut'],
    traitement: [
      'id_traitement',
      'id_maladie',
      'titre',
      'description',
      'precautions',
      'categorie',
      'priorite',
      'source_reference',
      'date_validation',
      'statut_validation',
      'date_creation',
      'date_modification',
    ],
    diagnostic: ['id_diagnostic', 'id_utilisateur', 'id_maladie', 'date_heure', 'chemin_image', 'etat_traitement', 'resultat', 'score_confiance', 'version_modele'],
    recommandation: ['id_recommandation', 'id_diagnostic', 'id_traitement', 'date_affichage', 'ordre_affichage', 'commentaire'],
  };
  for (const [table, cols] of Object.entries(expected)) {
    const [rows] = await pool.query(
      'SELECT column_name AS c FROM information_schema.columns WHERE table_schema = ? AND table_name = ?',
      [env.db.database, table]
    );
    const actual = rows.map((r) => r.c ?? r.COLUMN_NAME).sort();
    assert.deepEqual(actual, [...cols].sort(), table);
  }
});

test('clés étrangères : un diagnostic doit référencer un utilisateur existant', async () => {
  await rejects(pool.query("INSERT INTO diagnostic (id_utilisateur, chemin_image) VALUES (99999, 'a.jpg')"), 'ER_NO_REFERENCED_ROW_2');
});

test('unicité du téléphone (contrainte SQL)', async () => {
  await createUser({ telephone: '0190000001' });
  await rejects(createUser({ telephone: '0190000001' }), 'ER_DUP_ENTRY');
});

test('plusieurs utilisateurs sans e-mail sont acceptés (e-mail nullable), mais un e-mail ne peut servir deux fois', async () => {
  await createUser({ telephone: '0190000002' });
  await createUser({ telephone: '0190000003' });
  await pool.query("UPDATE utilisateur SET email = 'a@example.org' WHERE telephone = '0190000002'");
  await rejects(pool.query("UPDATE utilisateur SET email = 'a@example.org' WHERE telephone = '0190000003'"), 'ER_DUP_ENTRY');
});

test('rôle limité à PRODUCTEUR, AGENT ou ADMIN', async () => {
  await rejects(
    pool.query("INSERT INTO utilisateur (nom, telephone, mot_de_passe_hash, role) VALUES ('x', '0190000009', 'h', 'SUPERVISEUR')"),
    /role|Data truncated|ER_/i
  );
  await createUser({ telephone: '0190000020', role: 'ADMIN' }); // ADMIN est accepté
});

test('seul un AGENT peut être « en_attente » ou « refusee » (contrainte SQL)', async () => {
  await createUser({ telephone: '0190000021', role: 'AGENT', statut_validation: 'en_attente' }); // accepté
  await rejects(createUser({ telephone: '0190000022', role: 'PRODUCTEUR', statut_validation: 'en_attente' }), /ck_utilisateur_validation|CONSTRAINT|ER_/i);
  await rejects(createUser({ telephone: '0190000023', role: 'ADMIN', statut_validation: 'refusee' }), /ck_utilisateur_validation|CONSTRAINT|ER_/i);
});

test('decide_par : clé étrangère vers utilisateur, remise à NULL si l’administrateur est supprimé (SET NULL)', async () => {
  const admin = await createUser({ telephone: '0190000024', role: 'ADMIN' });
  const agent = await createUser({ telephone: '0190000025', role: 'AGENT' });
  await pool.query('UPDATE utilisateur SET decide_par = ? WHERE id_utilisateur = ?', [admin.id, agent.id]);
  await rejects(pool.query('UPDATE utilisateur SET decide_par = 99999 WHERE id_utilisateur = ?', [agent.id]), 'ER_NO_REFERENCED_ROW_2');
  await pool.query('DELETE FROM utilisateur WHERE id_utilisateur = ?', [admin.id]);
  const [[row]] = await pool.query('SELECT decide_par FROM utilisateur WHERE id_utilisateur = ?', [agent.id]);
  assert.equal(row.decide_par, null);
});

test('suppression d’un utilisateur ayant des diagnostics : refusée (RESTRICT)', async () => {
  const u = await createUser({ telephone: '0190000004' });
  await pool.query("INSERT INTO diagnostic (id_utilisateur, chemin_image) VALUES (?, 'a.jpg')", [u.id]);
  await rejects(pool.query('DELETE FROM utilisateur WHERE id_utilisateur = ?', [u.id]), 'ER_ROW_IS_REFERENCED_2');
});

test('suppression d’un diagnostic : ses recommandations sont supprimées (CASCADE)', async () => {
  const u = await createUser({ telephone: '0190000005' });
  const [d] = await pool.query("INSERT INTO diagnostic (id_utilisateur, chemin_image) VALUES (?, 'b.jpg')", [u.id]);
  const [t] = await pool.query("INSERT INTO traitement (titre, description) VALUES ('T', 'd')");
  await pool.query('INSERT INTO recommandation (id_diagnostic, id_traitement) VALUES (?, ?)', [d.insertId, t.insertId]);
  await pool.query('DELETE FROM diagnostic WHERE id_diagnostic = ?', [d.insertId]);
  const [rows] = await pool.query('SELECT * FROM recommandation WHERE id_diagnostic = ?', [d.insertId]);
  assert.equal(rows.length, 0);
});

test('suppression d’une fiche déjà rattachée à un diagnostic : refusée (RESTRICT)', async () => {
  const u = await createUser({ telephone: '0190000006' });
  const [d] = await pool.query("INSERT INTO diagnostic (id_utilisateur, chemin_image) VALUES (?, 'c.jpg')", [u.id]);
  const [t] = await pool.query("INSERT INTO traitement (titre, description) VALUES ('T2', 'd')");
  await pool.query('INSERT INTO recommandation (id_diagnostic, id_traitement) VALUES (?, ?)', [d.insertId, t.insertId]);
  await rejects(pool.query('DELETE FROM traitement WHERE id_traitement = ?', [t.insertId]), 'ER_ROW_IS_REFERENCED_2');
});

test('une même fiche ne peut être rattachée deux fois au même diagnostic (unicité)', async () => {
  const u = await createUser({ telephone: '0190000007' });
  const [d] = await pool.query("INSERT INTO diagnostic (id_utilisateur, chemin_image) VALUES (?, 'd.jpg')", [u.id]);
  const [t] = await pool.query("INSERT INTO traitement (titre, description) VALUES ('T3', 'd')");
  await pool.query('INSERT INTO recommandation (id_diagnostic, id_traitement) VALUES (?, ?)', [d.insertId, t.insertId]);
  await rejects(pool.query('INSERT INTO recommandation (id_diagnostic, id_traitement) VALUES (?, ?)', [d.insertId, t.insertId]), 'ER_DUP_ENTRY');
});

test('suppression d’une maladie : le diagnostic est conservé, id_maladie passe à NULL (SET NULL)', async () => {
  const u = await createUser({ telephone: '0190000008' });
  const [m] = await pool.query("INSERT INTO maladie (nom) VALUES ('Maladie jetable')");
  const [d] = await pool.query("INSERT INTO diagnostic (id_utilisateur, id_maladie, chemin_image) VALUES (?, ?, 'e.jpg')", [u.id, m.insertId]);
  await pool.query('DELETE FROM maladie WHERE id_maladie = ?', [m.insertId]);
  const [[row]] = await pool.query('SELECT id_maladie FROM diagnostic WHERE id_diagnostic = ?', [d.insertId]);
  assert.equal(row.id_maladie, null);
});

test('fiche "validee" sans source ou sans date : refusée par la base (CHECK)', async () => {
  await rejects(pool.query("INSERT INTO traitement (titre, description, statut_validation) VALUES ('x', 'y', 'validee')"), 'ck_traitement_validee');
  await rejects(
    pool.query("INSERT INTO traitement (titre, description, source_reference, statut_validation) VALUES ('x', 'y', 's', 'validee')"),
    'ck_traitement_validee'
  );
  await pool.query("INSERT INTO traitement (titre, description, source_reference, date_validation, statut_validation) VALUES ('ok', 'y', 's', '2026-01-01', 'validee')");
});

test('états techniques et résultats métier limités aux valeurs prévues, score entre 0 et 1', async () => {
  const u = await createUser({ telephone: '0190000010' });
  await rejects(pool.query("INSERT INTO diagnostic (id_utilisateur, chemin_image, etat_traitement) VALUES (?, 'f.jpg', 'termine')", [u.id]), /etat_traitement|Data truncated|ER_/i);
  await rejects(pool.query("INSERT INTO diagnostic (id_utilisateur, chemin_image, resultat) VALUES (?, 'g.jpg', 'malade')", [u.id]), /resultat|Data truncated|ER_/i);
  await rejects(pool.query("INSERT INTO diagnostic (id_utilisateur, chemin_image, score_confiance) VALUES (?, 'h.jpg', 1.5)", [u.id]), 'ck_diagnostic_score');
  // Valeurs valides, dont les NULL prévus par le modèle :
  await pool.query("INSERT INTO diagnostic (id_utilisateur, chemin_image, etat_traitement, resultat, score_confiance, version_modele) VALUES (?, 'i.jpg', 'completed', 'indetermine', 0.5000, 'v1')", [u.id]);
  await pool.query("INSERT INTO diagnostic (id_utilisateur, chemin_image) VALUES (?, 'j.jpg')", [u.id]);
  const [[row]] = await pool.query("SELECT etat_traitement, resultat, score_confiance, version_modele, id_maladie FROM diagnostic WHERE chemin_image = 'j.jpg'");
  assert.equal(row.etat_traitement, 'pending', 'état technique par défaut');
  assert.equal(row.resultat, null, 'pas de résultat tant que l’analyse n’a pas eu lieu');
  assert.equal(row.score_confiance, null);
  assert.equal(row.version_modele, null);
  assert.equal(row.id_maladie, null);
});

test('les index prévus existent', async () => {
  const [rows] = await pool.query(
    'SELECT DISTINCT index_name AS i FROM information_schema.statistics WHERE table_schema = ?',
    [env.db.database]
  );
  const names = rows.map((r) => r.i ?? r.INDEX_NAME);
  for (const idx of ['idx_diagnostic_utilisateur_date', 'idx_diagnostic_resultat_etat', 'idx_traitement_statut', 'uq_utilisateur_telephone', 'uq_recommandation_diag_trait']) {
    assert.ok(names.includes(idx), `index manquant : ${idx}`);
  }
});

test('requête principale de l’historique : filtrée par utilisateur et triée du plus récent au plus ancien', async () => {
  const u = await createUser({ telephone: '0190000011' });
  await pool.query("INSERT INTO diagnostic (id_utilisateur, chemin_image, date_heure) VALUES (?, 'k1.jpg', '2026-01-01 10:00:00'), (?, 'k2.jpg', '2026-02-01 10:00:00')", [u.id, u.id]);
  const [rows] = await pool.query('SELECT chemin_image FROM diagnostic WHERE id_utilisateur = ? ORDER BY date_heure DESC', [u.id]);
  assert.deepEqual(rows.map((r) => r.chemin_image), ['k2.jpg', 'k1.jpg']);
});

// ---------------------------------------------------------------------
// Système de recommandation : contraintes du référentiel des fiches
// ---------------------------------------------------------------------

test('priorité d’une fiche limitée à 1, 2 ou 3 (contrôle de cohérence du classement)', async () => {
  await rejects(pool.query("INSERT INTO traitement (titre, description, priorite) VALUES ('p', 'd', 0)"), 'ck_traitement_priorite');
  await rejects(pool.query("INSERT INTO traitement (titre, description, priorite) VALUES ('p', 'd', 4)"), 'ck_traitement_priorite');
  await pool.query("INSERT INTO traitement (titre, description, priorite) VALUES ('p', 'd', 3)");
});

test('catégorie d’une fiche limitée aux quatre valeurs prévues', async () => {
  await rejects(
    pool.query("INSERT INTO traitement (titre, description, categorie) VALUES ('c', 'd', 'traitement_chimique')"),
    /categorie|Data truncated|ER_/i
  );
});

test('une fiche rattachée à une maladie supprimée devient un conseil général (SET NULL)', async () => {
  const [m] = await pool.query("INSERT INTO maladie (nom) VALUES ('Maladie jetable fiche')");
  const [t] = await pool.query(
    "INSERT INTO traitement (id_maladie, titre, description) VALUES (?, 'Fiche liée', 'd')",
    [m.insertId]
  );
  await pool.query('DELETE FROM maladie WHERE id_maladie = ?', [m.insertId]);
  const [[row]] = await pool.query('SELECT id_maladie FROM traitement WHERE id_traitement = ?', [t.insertId]);
  assert.equal(row.id_maladie, null);
});

test('une fiche ne peut pas viser une maladie inexistante (clé étrangère)', async () => {
  await rejects(
    pool.query("INSERT INTO traitement (id_maladie, titre, description) VALUES (99999, 'Fiche orpheline', 'd')"),
    'ER_NO_REFERENCED_ROW_2'
  );
});
