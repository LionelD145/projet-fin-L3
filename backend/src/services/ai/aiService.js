// Interface d'intégration de l'intelligence artificielle, indépendante du fournisseur.
//
// Le reste de l'application n'appelle QUE :
//   getAiStatus()      -> l'IA est-elle utilisable ? (mode, configuration)
//   analyzeImage(...)  -> { resultat, score, modelVersion, simulated }
//
// Deux modes, jamais mélangés :
//   - "real" : appelle le service externe configuré (AI_API_URL, AI_API_KEY...).
//              S'il n'est pas configuré, on le dit clairement ; AUCUN résultat n'est inventé.
//   - "demo" : résultats SIMULÉS pour tester l'interface. Ils sont marqués comme tels en base
//              (version_modele = "demo-simulation") et affichés avec un bandeau d'avertissement.
//
// Pour changer de fournisseur : modifier uniquement providers/genericHttpProvider.js
// (ou ajouter un autre fournisseur) ; ce fichier et le reste de l'application restent identiques.
import { env } from '../../config/env.js';
import { DEMO_MODEL_VERSION } from '../../utils/serializers.js';
import { callHttpProvider } from './genericHttpProvider.js';
import { callDemoProvider } from './demoProvider.js';
import { RESULTATS, AiUnavailableError } from './aiErrors.js';

export { RESULTATS, AiUnavailableError };

export function getAiStatus() {
  const { ai } = env;
  if (ai.mode === 'demo') {
    return {
      mode: 'demo',
      configured: true,
      provider: null,
      message:
        "Mode démonstration : les résultats sont SIMULÉS et ne proviennent pas d'une analyse réelle. Ne les utilisez pas pour prendre une décision.",
    };
  }
  const missing = [];
  if (!ai.apiUrl) missing.push('AI_API_URL');
  if (!ai.apiKey) missing.push('AI_API_KEY');
  if (!ai.labelsSwollen.length) missing.push('AI_LABELS_SWOLLEN');
  if (!ai.labelsHealthy.length) missing.push('AI_LABELS_HEALTHY');
  if (missing.length) {
    return {
      mode: 'real',
      configured: false,
      provider: ai.provider || null,
      message:
        "Le service d'analyse par intelligence artificielle n'est pas encore configuré. Aucun diagnostic ne peut être lancé pour le moment.",
      missing,
    };
  }
  return { mode: 'real', configured: true, provider: ai.provider || null, message: null };
}

const clamp01 = (n) => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 1;

// Transforme la réponse brute d'un fournisseur en l'un des trois résultats métier.
// Toute réponse inutilisable donne "indetermine" (jamais une conclusion devinée).
export function normalizeProviderResponse(raw) {
  const { ai } = env;
  const indetermine = (score = null, modelVersion = null) => ({
    resultat: RESULTATS.INDETERMINE,
    score,
    modelVersion: modelVersion || ai.modelVersion || null,
  });

  if (!raw || typeof raw !== 'object') return indetermine();

  const modelVersion =
    typeof raw.model_version === 'string' && raw.model_version.trim() ? raw.model_version.trim().slice(0, 100) : null;
  const label = typeof raw.label === 'string' ? raw.label.trim().toLowerCase() : null;
  const score = clamp01(raw.score) ? raw.score : null;

  if (!label || score === null) return indetermine(score, modelVersion);
  // Sous le seuil de prudence : on ne conclut pas. Le score reste conservé tel quel.
  if (score < ai.minScore) return indetermine(score, modelVersion);

  if (ai.labelsSwollen.includes(label)) {
    return { resultat: RESULTATS.SUSPICION, score, modelVersion: modelVersion || ai.modelVersion || null };
  }
  if (ai.labelsHealthy.includes(label)) {
    return { resultat: RESULTATS.SAIN, score, modelVersion: modelVersion || ai.modelVersion || null };
  }
  // Étiquette inconnue (par exemple une autre maladie ou une classe non prévue) : indéterminé.
  return indetermine(score, modelVersion);
}

export async function analyzeImage({ buffer, mimeType }) {
  const status = getAiStatus();
  if (!status.configured) {
    throw new AiUnavailableError('IA_NON_CONFIGUREE', status.message);
  }

  if (status.mode === 'demo') {
    const sim = callDemoProvider(buffer);
    return { ...sim, modelVersion: DEMO_MODEL_VERSION, simulated: true };
  }

  const raw = await callHttpProvider({ buffer, mimeType }); // lève AiUnavailableError si échec réseau/HTTP
  return { ...normalizeProviderResponse(raw), simulated: false };
}
