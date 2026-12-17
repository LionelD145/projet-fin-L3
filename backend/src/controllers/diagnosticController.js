// Diagnostics du PRODUCTEUR. Toutes les requêtes filtrent sur l'identifiant de l'utilisateur
// connecté (lu dans la session, jamais dans l'URL ni le corps) : un producteur ne peut donc
// pas atteindre le diagnostic d'un autre en changeant un numéro. Un diagnostic qui n'est pas
// le sien est traité comme inexistant (404) pour ne pas révéler son existence.
import { pool } from '../config/db.js';
import { HttpError } from '../utils/httpError.js';
import {
  toDiagnosticDto,
  toTraitementDto,
  parseId,
  parsePagination,
  paginationMeta,
} from '../utils/serializers.js';
import { validate, listQuerySchema } from '../validators/schemas.js';
import { validateUploadedFile, storeImage, removeImage, resolveImagePath } from '../middlewares/upload.js';
import { getAiStatus } from '../services/ai/aiService.js';
import {
  runAnalysis,
  ensureRecommendations,
  fetchDisplayableRecommendations,
} from '../services/diagnosticService.js';
import { logger } from '../utils/logger.js';

const BASE_SELECT = `
  SELECT d.id_diagnostic, d.date_heure, d.etat_traitement, d.resultat, d.score_confiance,
         d.version_modele, d.chemin_image, d.organe, d.symptomes, d.localite, d.latitude, d.longitude, m.nom AS maladie_nom
    FROM diagnostic d
    LEFT JOIN maladie m ON m.id_maladie = d.id_maladie`;

export function toRecommendationDto(row) {
  return {
    id: row.id_recommandation,
    ordre: row.ordre_affichage,
    date_affichage: row.date_affichage,
    commentaire: row.commentaire ?? null,
    // Pourquoi cette fiche est proposée : maladie visée ou conseil général.
    motif: row.id_maladie
      ? `Conseil propre à la maladie « ${row.maladie_nom ?? 'détectée'} »`
      : 'Conseil général de prévention et de surveillance',
    fiche: toTraitementDto(row),
  };
}

async function findOwned(idParam, userId) {
  const id = parseId(idParam);
  if (!id) throw new HttpError(404, 'DIAGNOSTIC_INTROUVABLE', 'Diagnostic introuvable.');
  const [rows] = await pool.query(`${BASE_SELECT} WHERE d.id_diagnostic = ? AND d.id_utilisateur = ?`, [id, userId]);
  if (!rows[0]) throw new HttpError(404, 'DIAGNOSTIC_INTROUVABLE', 'Diagnostic introuvable.');
  return rows[0];
}

export async function createDiagnostic(req, res) {
  // 1. L'IA est-elle utilisable ? Sinon on le dit tout de suite, sans rien enregistrer.
  const ai = getAiStatus();
  if (!ai.configured) {
    throw new HttpError(503, 'IA_NON_CONFIGUREE', ai.message);
  }

  // 2. Validation serveur de l'image (type, taille déjà contrôlée par multer, signature réelle).
  const image = validateUploadedFile(req.file);

  // 3. Enregistrement du fichier puis de la ligne en base ("pending").
  const filename = await storeImage(image);

  // 3 bis. Qualification de la demande : organe photographié, symptômes observés, localité.
  const ORGANES = ['FEUILLE_JEUNE', 'FEUILLE_AGEE', 'RAMEAU', 'CABOSSE', 'ARBRE'];
  const corps = req.body ?? {};
  const organe = ORGANES.includes(corps.organe) ? corps.organe : null;
  const symptomes = typeof corps.symptomes === 'string' ? corps.symptomes.slice(0, 200) : null;
  const localite = typeof corps.localite === 'string' ? corps.localite.trim().slice(0, 80) || null : null;
  const nombre = (v, min, max) => {
    const n = Number(v);
    return Number.isFinite(n) && n >= min && n <= max ? n : null;
  };
  const latitude = nombre(corps.latitude, -90, 90);
  const longitude = nombre(corps.longitude, -180, 180);
  let idDiagnostic;
  try {
    const [result] = await pool.query(
      `INSERT INTO diagnostic
         (id_utilisateur, chemin_image, organe, symptomes, localite, latitude, longitude, etat_traitement)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')`,
      [req.user.id_utilisateur, filename, organe, symptomes, localite, latitude, longitude]
    );
    idDiagnostic = result.insertId;
  } catch (err) {
    await removeImage(filename); // pas de fichier orphelin si la base a échoué
    logger.error("Échec d'enregistrement du diagnostic", { error: err.message });
    throw new HttpError(500, 'ENREGISTREMENT_ECHOUE', "L'enregistrement du diagnostic a échoué. Réessayez.");
  }

  // 4. L'analyse se fait en arrière-plan ; le navigateur interroge ensuite l'état du diagnostic.
  setImmediate(() => {
    runAnalysis(idDiagnostic, { buffer: image.buffer, mimeType: image.mimeType }).catch((err) =>
      logger.error('runAnalysis a échoué de façon inattendue', { error: err.message })
    );
  });

  const row = await findOwned(idDiagnostic, req.user.id_utilisateur);
  res.status(202).json({ data: { diagnostic: toDiagnosticDto(row) } });
}

export async function listDiagnostics(req, res) {
  const q = validate(listQuerySchema, req.query);
  const pg = parsePagination(q);
  const where = ['d.id_utilisateur = ?'];
  const params = [req.user.id_utilisateur];
  if (q.resultat) {
    where.push('d.resultat = ?');
    params.push(q.resultat);
  }
  if (q.etat) {
    where.push('d.etat_traitement = ?');
    params.push(q.etat);
  }
  const clause = where.join(' AND ');
  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM diagnostic d WHERE ${clause}`, params);
  const [rows] = await pool.query(
    `${BASE_SELECT} WHERE ${clause} ORDER BY d.date_heure DESC, d.id_diagnostic DESC LIMIT ? OFFSET ?`,
    [...params, pg.limit, pg.offset]
  );
  res.json({ data: rows.map((r) => toDiagnosticDto(r)), pagination: paginationMeta(pg, Number(total)) });
}

export async function getDiagnostic(req, res) {
  const row = await findOwned(req.params.id, req.user.id_utilisateur);
  await ensureRecommendations(row.id_diagnostic);
  const recos = await fetchDisplayableRecommendations(row.id_diagnostic);
  res.json({
    data: {
      diagnostic: { ...toDiagnosticDto(row), recommandations: recos.map(toRecommendationDto) },
    },
  });
}

export async function getDiagnosticRecommendations(req, res) {
  const row = await findOwned(req.params.id, req.user.id_utilisateur);
  await ensureRecommendations(row.id_diagnostic);
  const recos = await fetchDisplayableRecommendations(row.id_diagnostic);
  res.json({ data: recos.map(toRecommendationDto) });
}

export async function getDiagnosticImage(req, res) {
  const row = await findOwned(req.params.id, req.user.id_utilisateur);
  sendImage(res, row.chemin_image);
}

// Envoi sécurisé d'une image (utilisé aussi par l'espace agent).
export function sendImage(res, filename) {
  const abs = resolveImagePath(filename);
  if (!abs) throw new HttpError(404, 'IMAGE_INTROUVABLE', 'Image introuvable.');
  res.set({
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    'Content-Disposition': 'inline',
  });
  res.sendFile(abs, (err) => {
    if (err && !res.headersSent) {
      res.status(404).json({ error: { code: 'IMAGE_INTROUVABLE', message: 'Image introuvable.' } });
    }
  });
}
