// Logique métier des diagnostics : exécution de l'analyse et rattachement des recommandations.
//
// SYSTÈME DE RECOMMANDATION (résumé)
//   Une fiche de recommandation peut viser une maladie précise (id_maladie renseigné) ou être
//   un conseil général (id_maladie NULL). Lorsqu'un diagnostic conclut à une suspicion, le serveur
//   rattache les fiches VALIDÉES applicables à cette maladie, classées par :
//     1. spécificité (fiche de la maladie avant conseil général) ;
//     2. priorité (3 = urgent, 2 = important, 1 = à connaître) ;
//     3. ancienneté de la fiche (ordre stable).
//   Le nombre de conseils affichés est plafonné pour rester lisible sur un téléphone.
//   Le rattachement est recalculé à chaque analyse ET à chaque consultation : une fiche retirée
//   disparaît immédiatement, une fiche validée après coup apparaît, une fiche devenue hors sujet
//   est détachée. Aucune fiche non validée n'est jamais rattachée.
import { pool } from '../config/db.js';
import { logger } from '../utils/logger.js';
import { analyzeImage, AiUnavailableError, RESULTATS } from './ai/aiService.js';

export const SWOLLEN_SHOOT_NAME = 'Swollen shoot du cacaoyer';

// Nombre maximum de conseils présentés pour un diagnostic.
export const MAX_RECOMMANDATIONS = 6;

const FICHE_COLUMNS = `
  t.id_traitement, t.id_maladie, t.titre, t.description, t.precautions, t.categorie, t.priorite,
  t.source_reference, t.date_validation, t.statut_validation, t.date_creation, t.date_modification,
  m.nom AS maladie_nom`;

// Fiches validées applicables à une maladie donnée, dans l'ordre d'affichage.
// (idMaladie peut être null : seuls les conseils généraux s'appliquent alors.)
const APPLICABLE_SQL = `
  SELECT ${FICHE_COLUMNS}
    FROM traitement t
    LEFT JOIN maladie m ON m.id_maladie = t.id_maladie
   WHERE t.statut_validation = 'validee'
     AND (t.id_maladie IS NULL OR t.id_maladie = ?)
   ORDER BY COALESCE(t.id_maladie IS NOT NULL AND t.id_maladie = ?, 0) DESC,
            t.priorite DESC,
            t.id_traitement
   LIMIT ?`;

async function findSwollenShootId() {
  const [rows] = await pool.query(
    "SELECT id_maladie FROM maladie WHERE nom = ? AND statut = 'active' LIMIT 1",
    [SWOLLEN_SHOOT_NAME]
  );
  return rows[0]?.id_maladie ?? null;
}

export async function selectApplicableFiches(idMaladie, limit = MAX_RECOMMANDATIONS) {
  const [rows] = await pool.query(APPLICABLE_SQL, [idMaladie ?? null, idMaladie ?? null, limit]);
  return rows;
}

// Aligne la table "recommandation" sur les fiches applicables du diagnostic.
// Appelée à la fin de l'analyse puis à chaque consultation (pour tenir compte d'une fiche
// validée ou retirée après coup). Ne fait rien si le diagnostic n'est pas une suspicion terminée.
export async function ensureRecommendations(idDiagnostic) {
  const [diag] = await pool.query(
    'SELECT resultat, etat_traitement, id_maladie FROM diagnostic WHERE id_diagnostic = ?',
    [idDiagnostic]
  );
  const d = diag[0];
  if (!d || d.etat_traitement !== 'completed' || d.resultat !== RESULTATS.SUSPICION) return;

  const fiches = await selectApplicableFiches(d.id_maladie);
  const ids = fiches.map((f) => f.id_traitement);

  // Détache les fiches qui ne sont plus pertinentes (retirée, autre maladie, au-delà du plafond).
  if (ids.length) {
    await pool.query(
      'DELETE FROM recommandation WHERE id_diagnostic = ? AND id_traitement NOT IN (?)',
      [idDiagnostic, ids]
    );
  } else {
    await pool.query('DELETE FROM recommandation WHERE id_diagnostic = ?', [idDiagnostic]);
  }

  // Réécrit l'ordre d'affichage selon le classement courant.
  for (let i = 0; i < ids.length; i += 1) {
    await pool.query(
      `INSERT INTO recommandation (id_diagnostic, id_traitement, ordre_affichage)
       VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE ordre_affichage = VALUES(ordre_affichage)`,
      [idDiagnostic, ids[i], i + 1]
    );
  }
}

// Recommandations affichables d'un diagnostic : uniquement des fiches VALIDÉES, et uniquement
// si le résultat est "suspicion_swollen_shoot". Le filtre est refait à chaque lecture : une fiche
// retirée disparaît immédiatement de l'affichage.
export async function fetchDisplayableRecommendations(idDiagnostic) {
  const [rows] = await pool.query(
    `SELECT r.id_recommandation, r.ordre_affichage, r.date_affichage, r.commentaire, ${FICHE_COLUMNS}
       FROM recommandation r
       JOIN traitement t ON t.id_traitement = r.id_traitement
       LEFT JOIN maladie m ON m.id_maladie = t.id_maladie
       JOIN diagnostic d ON d.id_diagnostic = r.id_diagnostic
      WHERE r.id_diagnostic = ?
        AND t.statut_validation = 'validee'
        AND d.etat_traitement = 'completed'
        AND d.resultat = 'suspicion_swollen_shoot'
      ORDER BY r.ordre_affichage, r.id_recommandation`,
    [idDiagnostic]
  );
  return rows;
}

// Dernier diagnostic terminé avec suspicion d'un producteur (null s'il n'en a pas).
export async function findLastSuspicionDiagnostic(userId) {
  const [rows] = await pool.query(
    `SELECT id_diagnostic
       FROM diagnostic
      WHERE id_utilisateur = ? AND etat_traitement = 'completed' AND resultat = 'suspicion_swollen_shoot'
      ORDER BY date_heure DESC, id_diagnostic DESC
      LIMIT 1`,
    [userId]
  );
  return rows[0]?.id_diagnostic ?? null;
}

// Conseils de prévention généraux (non liés à une maladie) : utilisés sur l'accueil d'un
// producteur qui n'a encore eu aucune suspicion. Aucune donnée inventée, uniquement des fiches
// validées par un administrateur.
export async function fetchGeneralPreventionFiches(limit = 3) {
  const [rows] = await pool.query(
    `SELECT ${FICHE_COLUMNS}
       FROM traitement t
       LEFT JOIN maladie m ON m.id_maladie = t.id_maladie
      WHERE t.statut_validation = 'validee'
        AND t.id_maladie IS NULL
        AND t.categorie = 'prevention'
      ORDER BY t.priorite DESC, t.id_traitement
      LIMIT ?`,
    [limit]
  );
  return rows;
}

// Exécute l'analyse d'un diagnostic déjà enregistré (appelée en arrière-plan).
// Ne lève jamais d'erreur : toute défaillance est consignée dans l'état du diagnostic.
export async function runAnalysis(idDiagnostic, { buffer, mimeType }) {
  try {
    await pool.query("UPDATE diagnostic SET etat_traitement = 'processing' WHERE id_diagnostic = ?", [idDiagnostic]);

    const analysis = await analyzeImage({ buffer, mimeType });
    const idMaladie = analysis.resultat === RESULTATS.SUSPICION ? await findSwollenShootId() : null;

    await pool.query(
      `UPDATE diagnostic
         SET etat_traitement = 'completed', resultat = ?, score_confiance = ?, version_modele = ?, id_maladie = ?
       WHERE id_diagnostic = ?`,
      [analysis.resultat, analysis.score, analysis.modelVersion, idMaladie, idDiagnostic]
    );
    await ensureRecommendations(idDiagnostic);
  } catch (err) {
    const reason = err instanceof AiUnavailableError ? err.code : 'ERREUR_INTERNE';
    logger.error("Échec de l'analyse", { id_diagnostic: idDiagnostic, reason, error: err.message });
    try {
      await pool.query("UPDATE diagnostic SET etat_traitement = 'error' WHERE id_diagnostic = ?", [idDiagnostic]);
    } catch (dbErr) {
      logger.error("Impossible d'enregistrer l'état d'erreur", { id_diagnostic: idDiagnostic, error: dbErr.message });
    }
  }
}

// Au démarrage du serveur : une analyse interrompue par un arrêt/redémarrage ne doit pas rester
// bloquée indéfiniment à "pending" ou "processing".
export async function markInterruptedDiagnostics() {
  const [res] = await pool.query(
    "UPDATE diagnostic SET etat_traitement = 'error' WHERE etat_traitement IN ('pending', 'processing')"
  );
  if (res.affectedRows) {
    logger.warn('Analyses interrompues marquées en erreur', { nombre: res.affectedRows });
  }
  return res.affectedRows;
}
