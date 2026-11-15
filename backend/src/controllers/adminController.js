// Espace administrateur : validation et suivi des comptes AGENT.
// L'administrateur gère des COMPTES. Il n'a accès ni aux diagnostics ni aux photos des producteurs
// (principe du moindre privilège) et ne peut agir que sur des comptes de rôle AGENT.
import { pool } from '../config/db.js';
import { HttpError } from '../utils/httpError.js';
import { logger } from '../utils/logger.js';
import { parseId, parsePagination, paginationMeta } from '../utils/serializers.js';
import { validate, adminAgentsQuerySchema, agentDecisionSchema } from '../validators/schemas.js';

// État affiché pour un agent, déduit de statut_validation et actif.
function etatOf(row) {
  if (row.statut_validation === 'en_attente') return 'en_attente';
  if (row.statut_validation === 'refusee') return 'refusee';
  return row.actif ? 'actif' : 'desactive';
}

const ETAT_LABELS = {
  en_attente: 'en attente de validation',
  refusee: 'refusé',
  actif: 'actif',
  desactive: 'désactivé',
};

function toAgentDto(row) {
  return {
    id: row.id_utilisateur,
    nom: row.nom,
    telephone: row.telephone,
    email: row.email ?? null,
    etat: etatOf(row),
    date_creation: row.date_creation,
    date_decision: row.date_decision ?? null,
    decide_par: row.decide_par_nom ?? null,
  };
}

const AGENT_SELECT = `
  SELECT u.id_utilisateur, u.nom, u.telephone, u.email, u.statut_validation, u.actif,
         u.date_creation, u.date_decision, d.nom AS decide_par_nom
  FROM utilisateur u
  LEFT JOIN utilisateur d ON d.id_utilisateur = u.decide_par`;

const FILTERS = {
  en_attente: "u.statut_validation = 'en_attente'",
  refusee: "u.statut_validation = 'refusee'",
  actif: "u.statut_validation = 'validee' AND u.actif = 1",
  desactive: "u.statut_validation = 'validee' AND u.actif = 0",
};

export async function summary(req, res) {
  const [[r]] = await pool.query(`
    SELECT
      COALESCE(SUM(role = 'AGENT' AND statut_validation = 'en_attente'), 0) AS en_attente,
      COALESCE(SUM(role = 'AGENT' AND statut_validation = 'validee' AND actif = 1), 0) AS actifs,
      COALESCE(SUM(role = 'AGENT' AND statut_validation = 'validee' AND actif = 0), 0) AS desactives,
      COALESCE(SUM(role = 'AGENT' AND statut_validation = 'refusee'), 0) AS refuses,
      COALESCE(SUM(role = 'PRODUCTEUR'), 0) AS producteurs
    FROM utilisateur`);
  res.json({
    data: {
      agents_en_attente: Number(r.en_attente),
      agents_actifs: Number(r.actifs),
      agents_desactives: Number(r.desactives),
      agents_refuses: Number(r.refuses),
      producteurs: Number(r.producteurs),
    },
  });
}

export async function listAgents(req, res) {
  const q = validate(adminAgentsQuerySchema, req.query);
  const pg = parsePagination(q);
  const where = q.statut ? `AND ${FILTERS[q.statut]}` : '';
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM utilisateur u WHERE u.role = 'AGENT' ${where}`);
  // Les demandes en attente d'abord, puis les plus récentes.
  const [rows] = await pool.query(
    `${AGENT_SELECT} WHERE u.role = 'AGENT' ${where}
     ORDER BY (u.statut_validation = 'en_attente') DESC, u.date_creation DESC, u.id_utilisateur DESC
     LIMIT ? OFFSET ?`,
    [pg.limit, pg.offset]
  );
  res.json({ data: rows.map(toAgentDto), pagination: paginationMeta(pg, Number(total)) });
}

// Chaque action est une transition d'état appliquée par UN SEUL UPDATE conditionnel : si deux
// administrateurs agissent en même temps, un seul gagne et l'autre reçoit un refus clair.
const TRANSITIONS = {
  valider: { set: "statut_validation = 'validee', actif = 1", from: "statut_validation IN ('en_attente', 'refusee')" },
  refuser: { set: "statut_validation = 'refusee'", from: "statut_validation = 'en_attente'" },
  desactiver: { set: 'actif = 0', from: "statut_validation = 'validee' AND actif = 1" },
  reactiver: { set: 'actif = 1', from: "statut_validation = 'validee' AND actif = 0" },
};

export async function decideAgent(req, res) {
  const id = parseId(req.params.id);
  if (!id) throw new HttpError(404, 'AGENT_INTROUVABLE', 'Agent introuvable.');
  const { action } = validate(agentDecisionSchema, req.body);
  const t = TRANSITIONS[action];

  const [result] = await pool.query(
    `UPDATE utilisateur SET ${t.set}, date_decision = NOW(), decide_par = ?
     WHERE id_utilisateur = ? AND role = 'AGENT' AND ${t.from}`,
    [req.user.id_utilisateur, id]
  );

  const [rows] = await pool.query(`${AGENT_SELECT} WHERE u.id_utilisateur = ? AND u.role = 'AGENT'`, [id]);
  if (!rows[0]) throw new HttpError(404, 'AGENT_INTROUVABLE', 'Agent introuvable.');
  if (result.affectedRows === 0) {
    throw new HttpError(409, 'ACTION_IMPOSSIBLE', `Action impossible : ce compte est actuellement ${ETAT_LABELS[etatOf(rows[0])]}.`);
  }
  logger.info('Décision sur un compte agent', { administrateur: req.user.id_utilisateur, agent: id, action });
  res.json({ data: { agent: toAgentDto(rows[0]) } });
}
