// Espace AGENT (première version : lecture seule, aucun droit d'administration).
// Un agent ne voit que les diagnostics "à suivre" : suspicion de swollen shoot, résultat
// indéterminé, ou analyse en erreur. Les diagnostics jugés sains par le modèle ne lui sont pas exposés.
import { pool } from '../config/db.js';
import { HttpError } from '../utils/httpError.js';
import { toDiagnosticDto, parseId, parsePagination, paginationMeta } from '../utils/serializers.js';
import { validate, listQuerySchema } from '../validators/schemas.js';
import { fetchDisplayableRecommendations } from '../services/diagnosticService.js';
import { toRecommendationDto, sendImage } from './diagnosticController.js';

export const FLAGGED_CONDITION =
  "(d.resultat IN ('suspicion_swollen_shoot', 'indetermine') OR d.etat_traitement = 'error')";

const AGENT_SELECT = `
  SELECT d.id_diagnostic, d.date_heure, d.etat_traitement, d.resultat, d.score_confiance,
         d.version_modele, d.chemin_image, d.organe, d.symptomes, d.localite, d.latitude, d.longitude,
  m.nom AS maladie_nom,
         u.nom AS producteur_nom, u.telephone AS producteur_telephone
    FROM diagnostic d
    JOIN utilisateur u ON u.id_utilisateur = d.id_utilisateur
    LEFT JOIN maladie m ON m.id_maladie = d.id_maladie`;

const toAgentDto = (row) => ({
  ...toDiagnosticDto(row, { imageBase: '/api/agent/diagnostics' }),
  producteur: { nom: row.producteur_nom, telephone: row.producteur_telephone },
});

export async function listFlaggedDiagnostics(req, res) {
  const q = validate(listQuerySchema, req.query);
  const pg = parsePagination(q);
  let clause = FLAGGED_CONDITION;
  if (q.type === 'suspicion') clause = "d.resultat = 'suspicion_swollen_shoot'";
  if (q.type === 'indetermine') clause = "d.resultat = 'indetermine'";
  if (q.type === 'erreur') clause = "d.etat_traitement = 'error'";

  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM diagnostic d WHERE ${clause}`);
  const [rows] = await pool.query(
    `${AGENT_SELECT} WHERE ${clause} ORDER BY d.date_heure DESC, d.id_diagnostic DESC LIMIT ? OFFSET ?`,
    [pg.limit, pg.offset]
  );
  res.json({ data: rows.map(toAgentDto), pagination: paginationMeta(pg, Number(total)) });
}

async function findFlagged(idParam) {
  const id = parseId(idParam);
  if (!id) throw new HttpError(404, 'DIAGNOSTIC_INTROUVABLE', 'Diagnostic introuvable.');
  const [rows] = await pool.query(`${AGENT_SELECT} WHERE d.id_diagnostic = ? AND ${FLAGGED_CONDITION}`, [id]);
  if (!rows[0]) throw new HttpError(404, 'DIAGNOSTIC_INTROUVABLE', 'Diagnostic introuvable.');
  return rows[0];
}

export async function getFlaggedDiagnostic(req, res) {
  const row = await findFlagged(req.params.id);
  const recos = await fetchDisplayableRecommendations(row.id_diagnostic);
  res.json({ data: { diagnostic: { ...toAgentDto(row), recommandations: recos.map(toRecommendationDto) } } });
}

export async function getFlaggedDiagnosticImage(req, res) {
  const row = await findFlagged(req.params.id);
  sendImage(res, row.chemin_image);
}
