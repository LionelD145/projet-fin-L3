import { CheckCircle2, AlertTriangle, HelpCircle, Loader2, WifiOff } from 'lucide-react';
import { RESULTAT_LABELS, diagnosticTone, formatScore } from '../utils/format.js';

// Bandeau principal d'un diagnostic. Formulation volontairement prudente :
// c'est une indication algorithmique, jamais un diagnostic agronomique définitif.
export default function Verdict({ diagnostic }) {
  const tone = diagnosticTone(diagnostic);
  const score = formatScore(diagnostic.score_confiance);

  const content = {
    pending: {
      icon: <Loader2 size={34} className="spin" aria-hidden />,
      title: diagnostic.etat_traitement === 'processing' ? 'Analyse en cours…' : 'Photo reçue, analyse en attente…',
      text: 'Gardez cette page ouverte : le résultat s’affichera tout seul.',
    },
    error: {
      icon: <WifiOff size={34} aria-hidden />,
      title: 'L’analyse n’a pas pu aboutir',
      text: 'Il s’agit d’un problème technique, pas d’un résultat sur votre plant. Réessayez dans quelques instants avec la même photo ou une nouvelle.',
    },
    alert: {
      icon: <AlertTriangle size={34} aria-hidden />,
      title: RESULTAT_LABELS.suspicion_swollen_shoot,
      text: 'Le modèle a repéré sur cette photo des signes qui pourraient correspondre au swollen shoot. Ce n’est pas un diagnostic confirmé : faites vérifier votre plant par un agent ou un technicien agricole avant toute décision.',
    },
    ok: {
      icon: <CheckCircle2 size={34} aria-hidden />,
      title: RESULTAT_LABELS.sain_selon_modele,
      text: 'Le modèle n’a pas repéré de signe de swollen shoot sur cette photo. Cela ne garantit pas que le plant est sain : au moindre doute, demandez l’avis d’un agent ou d’un technicien.',
    },
    unknown: {
      icon: <HelpCircle size={34} aria-hidden />,
      title: RESULTAT_LABELS.indetermine,
      text: 'Le modèle ne peut pas conclure à partir de cette photo. Reprenez une photo nette, en plein jour, avec les feuilles, les rameaux ou les cabosses bien visibles, ou demandez l’avis d’un agent ou d’un technicien compétent.',
    },
  }[tone];

  return (
    <section className={`verdict verdict-${tone}`} aria-live="polite" aria-labelledby="verdict-title">
      <div className="verdict-icon">{content.icon}</div>
      <div>
        <h2 id="verdict-title">{content.title}</h2>
        <p>{content.text}</p>
        {tone !== 'pending' && tone !== 'error' && (
          <p className="score-line">
            Résultat fourni par un outil automatique : c’est une indication, pas un diagnostic agronomique définitif.
            {score && ` Indice du modèle : ${score} (valeur brute, non calibrée : ce n’est pas une probabilité que le plant soit malade).`}
          </p>
        )}
      </div>
    </section>
  );
}
