// Transforme les lignes SQL en objets envoyés au frontend.
// On n'expose jamais le chemin du fichier sur le serveur ni le hash du mot de passe.
export const DEMO_MODEL_VERSION = 'demo-simulation';

export function toUserDto(row) {
  return {
    id: row.id_utilisateur,
    nom: row.nom,
    telephone: row.telephone,
    email: row.email ?? null,
    role: row.role,
    date_creation: row.date_creation,
  };
}

export function toDiagnosticDto(row, { imageBase = '/api/diagnostics' } = {}) {
  return {
    id: row.id_diagnostic,
    date_heure: row.date_heure,
    etat_traitement: row.etat_traitement,
    resultat: row.resultat ?? null,
    // Indice brut du modèle, NON calibré : ce n'est pas une probabilité de maladie.
    score_confiance: row.score_confiance === null || row.score_confiance === undefined ? null : Number(row.score_confiance),
    version_modele: row.version_modele ?? null,
    est_simulation: row.version_modele === DEMO_MODEL_VERSION,
    maladie: row.maladie_nom ?? null,
    organe: row.organe ?? null,
    symptomes: row.symptomes ?? null,
    localite: row.localite ?? null,
    latitude: row.latitude === null || row.latitude === undefined ? null : Number(row.latitude),
    longitude: row.longitude === null || row.longitude === undefined ? null : Number(row.longitude),
    image_url: `${imageBase}/${row.id_diagnostic}/image`,
  };
}

// Fiche de recommandation. `maladie` vaut null pour un conseil général (toutes maladies).
export function toTraitementDto(row) {
  return {
    id: row.id_traitement,
    titre: row.titre,
    description: row.description,
    precautions: row.precautions ?? null,
    categorie: row.categorie ?? 'information',
    // 1 = à connaître, 2 = important, 3 = urgent. Sert uniquement au classement de l'affichage.
    priorite: row.priorite === null || row.priorite === undefined ? 1 : Number(row.priorite),
    maladie_id: row.id_maladie ?? null,
    maladie: row.maladie_nom ?? null,
    source_reference: row.source_reference ?? null,
    date_validation: row.date_validation ?? null,
    statut_validation: row.statut_validation,
    date_creation: row.date_creation ?? null,
    date_modification: row.date_modification ?? null,
  };
}

export function parseId(value) {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 && n < 2147483647 ? n : null;
}

export function parsePagination(query, { defaultLimit = 10, maxLimit = 50 } = {}) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const limit = Math.min(maxLimit, Math.max(1, parseInt(query.limit, 10) || defaultLimit));
  return { page, limit, offset: (page - 1) * limit };
}

export function paginationMeta({ page, limit }, total) {
  return { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) };
}
