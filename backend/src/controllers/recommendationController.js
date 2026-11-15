import { pool } from '../config/db.js';
import { toTraitementDto } from '../utils/serializers.js';
import { validate, fichesQuerySchema } from '../validators/schemas.js';

// Fiches de recommandation consultées depuis l'espace producteur ou agent.
//  - PRODUCTEUR : uniquement les fiches au statut "validee" (le filtre ?statut est ignoré).
//  - AGENT      : toutes les fiches, avec leur statut de validation, leur source et leur date
//                 (filtres facultatifs : ?statut=, ?categorie=, ?maladie=, ?q=).
//
// Le classement suit le même ordre que celui appliqué aux diagnostics : priorité décroissante
// puis ancienneté, afin que les pages « Recommandations » et « Diagnostic » racontent la même chose.
export async function listFiches(req, res) {
  const q = validate(fichesQuerySchema, req.query);
  const where = [];
  const params = [];

  if (req.user.role === 'PRODUCTEUR') {
    where.push("t.statut_validation = 'validee'");
  } else if (q.statut) {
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
    where.push('(t.titre LIKE ? OR t.description LIKE ?)');
    const like = `%${q.q}%`;
    params.push(like, like);
  }

  const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const [rows] = await pool.query(
    `SELECT t.id_traitement, t.id_maladie, t.titre, t.description, t.precautions, t.categorie, t.priorite,
            t.source_reference, t.date_validation, t.statut_validation, t.date_creation, t.date_modification,
            m.nom AS maladie_nom
       FROM traitement t
       LEFT JOIN maladie m ON m.id_maladie = t.id_maladie
       ${clause}
      ORDER BY t.priorite DESC, t.id_traitement
      LIMIT 200`,
    params
  );
  res.json({ data: rows.map(toTraitementDto) });
}
