// FOURNISSEUR DE DÉMONSTRATION : produit des résultats SIMULÉS.
// Il ne regarde pas réellement l'image : il en dérive un résultat à partir d'une empreinte
// (hash) du fichier, pour que la même image redonne toujours le même résultat.
// Il sert uniquement à tester l'interface et le parcours utilisateur.
// Il n'est utilisé que si AI_MODE=demo, et est refusé en production par défaut.
import crypto from 'node:crypto';

export function callDemoProvider(buffer) {
  const digest = crypto.createHash('sha256').update(buffer).digest();
  const pick = digest[0] % 3;
  const score = Math.round((0.55 + (digest[1] % 40) / 100) * 100) / 100; // entre 0,55 et 0,94
  if (pick === 0) return { resultat: 'sain_selon_modele', score };
  if (pick === 1) return { resultat: 'suspicion_swollen_shoot', score };
  return { resultat: 'indetermine', score: Math.min(score, 0.5) };
}
