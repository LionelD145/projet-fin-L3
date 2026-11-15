import {
  CheckCircle2,
  AlertTriangle,
  HelpCircle,
  Loader2,
  WifiOff,
  ShieldCheck,
  Eye,
  ClipboardCheck,
  BookOpen,
} from 'lucide-react';
import {
  RESULTAT_SHORT,
  ETAT_LABELS,
  STATUT_FICHE_LABELS,
  CATEGORIE_LABELS,
  prioriteLabel,
  prioriteTone,
  diagnosticTone,
} from '../utils/format.js';

// Pastille d'un diagnostic : montre le RÉSULTAT quand l'analyse est terminée,
// sinon l'ÉTAT TECHNIQUE (en attente, en cours, échec). Les deux notions ne sont jamais mélangées.
export function DiagnosticBadge({ diagnostic }) {
  const tone = diagnosticTone(diagnostic);
  const icons = {
    ok: <CheckCircle2 size={16} aria-hidden />,
    alert: <AlertTriangle size={16} aria-hidden />,
    unknown: <HelpCircle size={16} aria-hidden />,
    error: <WifiOff size={16} aria-hidden />,
    pending: <Loader2 size={16} className="spin" aria-hidden />,
  };
  const text =
    diagnostic.etat_traitement === 'completed'
      ? RESULTAT_SHORT[diagnostic.resultat] || 'Indéterminé'
      : ETAT_LABELS[diagnostic.etat_traitement];
  return (
    <span className={`badge badge-${tone}`}>
      {icons[tone]}
      {text}
    </span>
  );
}

export function SimulationBadge() {
  return <span className="badge badge-pending">Simulation</span>;
}

export function FicheStatusBadge({ statut }) {
  const tone = statut === 'validee' ? 'ok' : statut === 'brouillon' ? 'pending' : 'neutral';
  return <span className={`badge badge-${tone}`}>{STATUT_FICHE_LABELS[statut] || statut}</span>;
}

// Icône de la catégorie d'une fiche : elle aide à distinguer « que faire » de « pour comprendre »
// sans lire le texte.
const CATEGORY_ICONS = {
  prevention: ShieldCheck,
  surveillance: Eye,
  action: ClipboardCheck,
  information: BookOpen,
};

export function CategoryIcon({ categorie, size = 17 }) {
  const Icon = CATEGORY_ICONS[categorie] || BookOpen;
  return <Icon size={size} aria-hidden />;
}

export function CategorieBadge({ categorie }) {
  return (
    <span className={`badge badge-cat badge-cat-${categorie}`}>
      <CategoryIcon categorie={categorie} size={15} />
      {CATEGORIE_LABELS[categorie] || 'Conseil'}
    </span>
  );
}

// Priorité d'un conseil : 1 = à connaître, 2 = important, 3 = prioritaire.
export function PriorityBadge({ priorite }) {
  const p = Number(priorite) || 1;
  return (
    <span className={`badge badge-${prioriteTone(p)}`} title={`Priorité ${p} sur 3`}>
      <span className={`dot dot-${prioriteTone(p)}`} aria-hidden="true" />
      {prioriteLabel(p)}
    </span>
  );
}
