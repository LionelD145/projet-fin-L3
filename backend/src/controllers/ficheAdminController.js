// Espace administrateur : gestion du référentiel de recommandations.
//
// L'administrateur est le garant de la qualité des conseils : il rédige les fiches, les relie à une
// maladie (ou les laisse « générales »), puis les VALIDE en renseignant une source et une date.
// Seules les fiches validées sont proposées aux producteurs ; retirer une fiche la fait disparaître
// immédiatement, sans effacer l'historique des diagnostics.
import { pool } from '../config/db.js';
import { HttpError } from '../utils/httpError.js';
import { logger } from '../utils/logger.js';
import { parseId, parsePagination, paginationMeta, toTraitementDto } from '../utils/serializers.js';
import {
  validate,
  fichesQuerySchema,
  ficheCreateSchema,
  ficheUpdateSchema,
  ficheDecisionSchema,
} from '../validators/schemas.js';

const SELECT = `
  SELECT t.id_traitement, t.id_maladie, t.titre, t.description, t.precautions, t.categorie, t.priorite,
         t.source_reference, t.date_validation, t.statut_validation, t.date_creation, t.date_modification,
         m.nom AS maladie_nom
    FROM traitement t
    LEFT JOIN maladie m ON m.id_maladie = t.id_maladie`;

const STATUT_LABELS = { brouillon: 'brouillon', validee: 'validée', retiree: 'retirée' };

async function readFiche(id) {
  const [rows] = await pool.query(`${SELECT} WHERE t.id_traitement = ?`, [id]);
  return rows[0] ?? null;
}

// Une fiche ne peut être validée que si une source ET une date de validation existent.
// La base le vérifie aussi (contrainte CHECK) ; on renvoie ici un message compréhensible.
function assertCompletePourValidation(fiche) {
  const manque = [];
  if (!fiche.source_reference) manque.push('source_reference');
  if (!fiche.date_validation) manque.push('date_validation');
  if (manque.length) {
    const details = Object.fromEntries(manque.map((c) => [c, 'Requis pour valider une fiche.']));
    throw new HttpError(
      400,
      'FICHE_INCOMPLETE',
      'Pour valider une fiche, renseignez sa source de référence et sa date de validation.',
      details
    );
  }
}

async function assertMaladieExiste(idMaladie) {
  if (!idMaladie) return;
  const [rows] = await pool.query("SELECT 1 FROM maladie WHERE id_maladie = ? AND statut = 'active'", [idMaladie]);
  if (!rows.length) throw new HttpError(400, 'MALADIE_INTROUVABLE', 'Cette maladie n’existe pas dans le référentiel.');
}

export async function summary(req, res) {
  const [[r]] = await pool.query(`
    SELECT
      COALESCE(SUM(statut_validation = 'validee'), 0) AS validees,
      COALESCE(SUM(statut_validation = 'brouillon'), 0) AS brouillons,
      COALESCE(SUM(statut_validation = 'retiree'), 0) AS retirees,
      COALESCE(SUM(statut_validation = 'validee' AND id_maladie IS NULL), 0) AS generales
    FROM traitement`);
  res.json({
    data: {
      fiches_validees: Number(r.validees),
      fiches_brouillon: Number(r.brouillons),
      fiches_retirees: Number(r.retirees),
      fiches_generales: Number(r.generales),
    },
  });
}

export async function listFiches(req, res) {
  const q = validate(fichesQuerySchema, req.query);
  const pg = parsePagination(q);
  const where = [];
  const params = [];

  if (q.statut) {
    where.push('t.statut_validation = ?');
    params.push(q.statut);
  }
  if (q.categorie) {
    where.push('t.categorie = ?');
    params.push(q.categorie);
  }
  if (q.maladie) {
    where.push('t.id_maladie = ?');
    params.push(q.maladie);
  }
  if (q.q) {
    where.push('(t.titre LIKE ? OR t.description LIKE ? OR t.source_reference LIKE ?)');
    const like = `%${q.q}%`;
    params.push(like, like, like);
  }
  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM traitement t ${clause}`, params);
  // Les brouillons d'abord : ce sont eux qui attendent une décision.
  const [rows] = await pool.query(
    `${SELECT} ${clause}
      ORDER BY FIELD(t.statut_validation, 'brouillon', 'retiree', 'validee'), t.priorite DESC, t.id_traitement DESC
      LIMIT ? OFFSET ?`,
    [...params, pg.limit, pg.offset]
  );
  res.json({ data: rows.map(toTraitementDto), pagination: paginationMeta(pg, Number(total)) });
}

export async function getFiche(req, res) {
  const id = parseId(req.params.id);
  const fiche = id ? await readFiche(id) : null;
  if (!fiche) throw new HttpError(404, 'FICHE_INTROUVABLE', 'Fiche introuvable.');
  res.json({ data: { fiche: toTraitementDto(fiche) } });
}

export async function createFiche(req, res) {
  const body = validate(ficheCreateSchema, req.body);
  await assertMaladieExiste(body.id_maladie);
  if (body.statut_validation === 'validee') assertCompletePourValidation(body);

  const [result] = await pool.query(
    `INSERT INTO traitement
       (id_maladie, titre, description, precautions, categorie, priorite,
        source_reference, date_validation, statut_validation)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      body.id_maladie,
      body.titre,
      body.description,
      body.precautions,
      body.categorie,
      body.priorite,
      body.source_reference,
      body.date_validation,
      body.statut_validation,
    ]
  );
  logger.info('Fiche de recommandation créée', { administrateur: req.user.id_utilisateur, fiche: result.insertId });
  res.status(201).json({ data: { fiche: toTraitementDto(await readFiche(result.insertId)) } });
}

export async function updateFiche(req, res) {
  const id = parseId(req.params.id);
  if (!id) throw new HttpError(404, 'FICHE_INTROUVABLE', 'Fiche introuvable.');
  const patch = validate(ficheUpdateSchema, req.body);
  const current = await readFiche(id);
  if (!current) throw new HttpError(404, 'FICHE_INTROUVABLE', 'Fiche introuvable.');

  const merged = { ...current, ...patch };
  if (patch.id_maladie !== undefined) await assertMaladieExiste(patch.id_maladie);
  // Une fiche déjà validée doit rester complète après modification.
  if (merged.statut_validation === 'validee') assertCompletePourValidation(merged);

  const columns = [];
  const params = [];
  for (const [key, value] of Object.entries(patch)) {
    columns.push(`${key} = ?`);
    params.push(value);
  }
  if (!columns.length) {
    res.json({ data: { fiche: toTraitementDto(current) } });
    return;
  }
  await pool.query(`UPDATE traitement SET ${columns.join(', ')} WHERE id_traitement = ?`, [...params, id]);
  logger.info('Fiche de recommandation modifiée', { administrateur: req.user.id_utilisateur, fiche: id });
  res.json({ data: { fiche: toTraitementDto(await readFiche(id)) } });
}

// Transitions : valider (brouillon/retirée -> validée), retirer (validée -> retirée),
// brouillon (validée/retirée -> brouillon). Chaque action est un UPDATE conditionnel unique :
// deux administrateurs simultanés ne peuvent pas produire d'état incohérent.
const TRANSITIONS = {
  valider: { set: "statut_validation = 'validee'", from: "statut_validation IN ('brouillon', 'retiree')" },
  retirer: { set: "statut_validation = 'retiree'", from: "statut_validation = 'validee'" },
  brouillon: { set: "statut_validation = 'brouillon'", from: "statut_validation IN ('validee', 'retiree')" },
};

export async function decideFiche(req, res) {
  const id = parseId(req.params.id);
  if (!id) throw new HttpError(404, 'FICHE_INTROUVABLE', 'Fiche introuvable.');
  const { action } = validate(ficheDecisionSchema, req.body);
  const fiche = await readFiche(id);
  if (!fiche) throw new HttpError(404, 'FICHE_INTROUVABLE', 'Fiche introuvable.');

  if (action === 'valider') assertCompletePourValidation(fiche);

  const t = TRANSITIONS[action];
  const [result] = await pool.query(
    `UPDATE traitement SET ${t.set} WHERE id_traitement = ? AND ${t.from}`,
    [id]
  );

  if (result.affectedRows === 0) {
    throw new HttpError(
      409,
      'ACTION_IMPOSSIBLE',
      `Action impossible : cette fiche est actuellement ${STATUT_LABELS[fiche.statut_validation] ||
        fiche.statut_validation}.`
    );
  }
  logger.info('Décision sur une fiche de recommandation', {
    administrateur: req.user.id_utilisateur,
    fiche: id,
    action,
  });
  res.json({ data: { fiche: toTraitementDto(await readFiche(id)) } });
}

// Référentiel des maladies qui peuvent être associées à une fiche.
export async function listMaladies(req, res) {
  const [rows] = await pool.query(
    "SELECT id_maladie, nom, description FROM maladie WHERE statut = 'active' ORDER BY nom"
  );
  res.json({ data: rows.map((r) => ({ id: r.id_maladie, nom: r.nom, description: r.description ?? null })) });
}
