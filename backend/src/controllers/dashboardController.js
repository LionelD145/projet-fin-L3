// Tableaux de bord : tous les indicateurs sont CALCULÉS à partir des données en base.
// Aucune statistique ni alerte n'est inventée.
import { pool } from '../config/db.js';
import { toDiagnosticDto, toTraitementDto } from '../utils/serializers.js';
import { FLAGGED_CONDITION } from './agentController.js';
import {
  findLastSuspicionDiagnostic,
  ensureRecommendations,
  fetchDisplayableRecommendations,
  fetchGeneralPreventionFiches,
} from '../services/diagnosticService.js';

const n = (v) => Number(v || 0);

// Conseils mis en avant sur l'accueil d'un producteur :
//  - s'il a déjà eu une suspicion, les fiches validées rattachées à son dernier diagnostic concerné ;
//  - sinon, des conseils généraux de prévention (jamais un conseil propre à une maladie qu'il n'a pas).
async function buildConseils(userId) {
  const idSuspicion = await findLastSuspicionDiagnostic(userId);
  if (idSuspicion) {
    await ensureRecommendations(idSuspicion);
    const rows = await fetchDisplayableRecommendations(idSuspicion);
    return {
      motif: rows.length ? 'suspicion' : null,
      diagnostic_id: idSuspicion,
      fiches: rows.map(toTraitementDto),
    };
  }
  const rows = await fetchGeneralPreventionFiches(3);
  return {
    motif: rows.length ? 'prevention' : null,
    diagnostic_id: null,
    fiches: rows.map(toTraitementDto),
  };
}

export async function producerDashboard(req, res) {
  const userId = req.user.id_utilisateur;

  const [[c]] = await pool.query(
    `SELECT COUNT(*) AS total,
            SUM(etat_traitement IN ('pending', 'processing')) AS en_cours,
            SUM(etat_traitement = 'error') AS erreurs,
            SUM(resultat = 'suspicion_swollen_shoot') AS suspicions,
            SUM(resultat = 'sain_selon_modele') AS sains,
            SUM(resultat = 'indetermine') AS indetermines
       FROM diagnostic WHERE id_utilisateur = ?`,
    [userId]
  );
  const [recent] = await pool.query(
    `SELECT d.id_diagnostic, d.date_heure, d.etat_traitement, d.resultat, d.score_confiance,
            d.version_modele, d.organe, d.localite, m.nom AS maladie_nom
       FROM diagnostic d LEFT JOIN maladie m ON m.id_maladie = d.id_maladie
      WHERE d.id_utilisateur = ? ORDER BY d.date_heure DESC, d.id_diagnostic DESC LIMIT 5`,
    [userId]
  );
  const [[f]] = await pool.query("SELECT COUNT(*) AS n FROM traitement WHERE statut_validation = 'validee'");
  const conseils = await buildConseils(userId);
  const dernier = recent.find((r) => r.etat_traitement === 'completed');

  res.json({
    data: {
      total_diagnostics: n(c.total),
      en_cours: n(c.en_cours),
      erreurs: n(c.erreurs),
      par_resultat: {
        suspicion_swollen_shoot: n(c.suspicions),
        sain_selon_modele: n(c.sains),
        indetermine: n(c.indetermines),
      },
      diagnostics_recents: recent.map((r) => toDiagnosticDto(r)),
      dernier_resultat: dernier ? toDiagnosticDto(dernier) : null,
      fiches_validees_disponibles: n(f.n),
      conseils,
    },
  });
}

export async function agentDashboard(req, res) {
  const [[c]] = await pool.query(
    `SELECT SUM(resultat = 'suspicion_swollen_shoot') AS suspicions,
            SUM(resultat = 'indetermine') AS indetermines,
            SUM(etat_traitement = 'error') AS erreurs,
            SUM(resultat = 'suspicion_swollen_shoot' AND date_heure >= UTC_TIMESTAMP() - INTERVAL 7 DAY) AS suspicions_7j,
            SUM(resultat = 'indetermine' AND date_heure >= UTC_TIMESTAMP() - INTERVAL 7 DAY) AS indetermines_7j,
            SUM(etat_traitement = 'error' AND date_heure >= UTC_TIMESTAMP() - INTERVAL 7 DAY) AS erreurs_7j
       FROM diagnostic d WHERE ${FLAGGED_CONDITION}`
  );
  const [recent] = await pool.query(
    `SELECT d.id_diagnostic, d.date_heure, d.etat_traitement, d.resultat, d.score_confiance,
            d.version_modele, d.organe, d.localite, m.nom AS maladie_nom, u.nom AS producteur_nom
       FROM diagnostic d
       JOIN utilisateur u ON u.id_utilisateur = d.id_utilisateur
       LEFT JOIN maladie m ON m.id_maladie = d.id_maladie
      WHERE ${FLAGGED_CONDITION}
      ORDER BY d.date_heure DESC, d.id_diagnostic DESC LIMIT 10`
  );

  const s7 = n(c.suspicions_7j);
  const i7 = n(c.indetermines_7j);
  const e7 = n(c.erreurs_7j);
  const alertes = [];
  if (s7 > 0) {
    alertes.push({
      type: 'suspicion',
      niveau: 'attention',
      nombre: s7,
      message: `${s7} diagnostic(s) avec suspicion de swollen shoot sur les 7 derniers jours.`,
    });
  }
  if (i7 > 0) {
    alertes.push({
      type: 'indetermine',
      niveau: 'info',
      nombre: i7,
      message: `${i7} résultat(s) indéterminé(s) sur les 7 derniers jours : un examen complémentaire est conseillé.`,
    });
  }
  if (e7 > 0) {
    alertes.push({
      type: 'erreur',
      niveau: 'info',
      nombre: e7,
      message: `${e7} analyse(s) en erreur technique sur les 7 derniers jours.`,
    });
  }

  res.json({
    data: {
      a_suivre: { suspicions: n(c.suspicions), indetermines: n(c.indetermines), erreurs: n(c.erreurs) },
      sur_7_jours: { suspicions: s7, indetermines: i7, erreurs: e7 },
      alertes,
      diagnostics_a_suivre_recents: recent.map((r) => ({
        ...toDiagnosticDto(r, { imageBase: '/api/agent/diagnostics' }),
        producteur: { nom: r.producteur_nom },
      })),
    },
  });
}
