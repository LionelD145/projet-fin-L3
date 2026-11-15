// Adaptateur HTTP générique : envoie l'image au service configuré et lit sa réponse JSON.
//
// CONTRAT ATTENDU (à adapter ici si votre fournisseur utilise un autre format) :
//   Requête  : POST AI_API_URL, multipart/form-data, champ fichier AI_IMAGE_FIELD (défaut "image"),
//              en-tête "Authorization: Bearer <AI_API_KEY>".
//   Réponse  : JSON { "label": "<étiquette de classe>", "score": <nombre entre 0 et 1>,
//                     "model_version": "<facultatif>" }
//
// Ce fichier ne contient volontairement AUCUNE URL, clé ou réponse fictive. La clé API n'existe
// que côté serveur (variables d'environnement) et n'est jamais renvoyée au navigateur ni journalisée.
import { env } from '../../config/env.js';
import { AiUnavailableError } from './aiErrors.js';
import { logger } from '../../utils/logger.js';

export async function callHttpProvider({ buffer, mimeType }) {
  const { apiUrl, apiKey, imageField, timeoutMs } = env.ai;

  const form = new FormData();
  form.append(imageField, new Blob([buffer], { type: mimeType }), 'image');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  let response;
  try {
    response = await fetch(apiUrl, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
      body: form,
      signal: controller.signal,
    });
  } catch (err) {
    if (err.name === 'AbortError') {
      throw new AiUnavailableError('IA_DELAI_DEPASSE', "Le service d'analyse a mis trop de temps à répondre.");
    }
    logger.warn('Échec réseau vers le service IA', { reason: err.cause?.code || err.message });
    throw new AiUnavailableError('IA_INJOIGNABLE', "Le service d'analyse est injoignable pour le moment.");
  } finally {
    clearTimeout(timer);
  }

  if (!response.ok) {
    logger.warn('Le service IA a répondu par une erreur HTTP', { status: response.status });
    throw new AiUnavailableError('IA_ERREUR_HTTP', "Le service d'analyse a renvoyé une erreur.");
  }

  try {
    return await response.json();
  } catch {
    // Réponse non JSON : inutilisable. aiService la traduira en résultat "indetermine".
    return null;
  }
}
