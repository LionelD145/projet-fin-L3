// Libellés et formats d'affichage (tout le texte visible par l'utilisateur est en français).
const dateTime = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'medium', timeStyle: 'short' });
const dateOnly = new Intl.DateTimeFormat('fr-FR', { dateStyle: 'long', timeZone: 'UTC' });

export function formatDateTime(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : dateTime.format(d);
}

// Les dates "sans heure" (date de validation) sont lues en UTC pour éviter tout décalage d'un jour.
export function formatDate(iso) {
  if (!iso) return '—';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '—' : dateOnly.format(d);
}

export function formatScore(score) {
  if (score === null || score === undefined) return null;
  return Number(score).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export const RESULTAT_LABELS = {
  sain_selon_modele: 'Aucun signe repéré par le modèle',
  suspicion_swollen_shoot: 'Suspicion de swollen shoot',
  indetermine: 'Résultat indéterminé',
};

export const RESULTAT_SHORT = {
  sain_selon_modele: 'Aucun signe repéré',
  suspicion_swollen_shoot: 'Suspicion',
  indetermine: 'Indéterminé',
};

export const ETAT_LABELS = {
  pending: 'En attente',
  processing: 'Analyse en cours',
  completed: 'Analyse terminée',
  error: 'Échec technique',
};

export const ROLE_LABELS = { PRODUCTEUR: 'Producteur', AGENT: 'Agent', ADMIN: 'Administrateur' };

// États d'un compte agent vu par l'administrateur.
export const AGENT_ETAT_LABELS = { en_attente: 'En attente', actif: 'Actif', desactive: 'Désactivé', refusee: 'Refusé' };
export const AGENT_ETAT_TONE = { en_attente: 'pending', actif: 'ok', desactive: 'neutral', refusee: 'alert' };

export const STATUT_FICHE_LABELS = {
  validee: 'Validée',
  brouillon: 'Brouillon (non validée)',
  retiree: 'Retirée',
};

// Fiches de recommandation : vocabulaire partagé par toutes les pages.
export const CATEGORIE_LABELS = {
  prevention: 'Prévention',
  surveillance: 'Surveillance',
  action: 'Que faire',
  information: 'Pour comprendre',
};

export const CATEGORIE_HINTS = {
  prevention: 'Gestes à faire avant l’apparition d’un problème',
  surveillance: 'Ce qu’il faut observer et quand revenir',
  action: 'La démarche à suivre face à un résultat',
  information: 'Ce qu’il faut savoir pour bien interpréter le résultat',
};

export const PRIORITE_LABELS = { 1: 'À connaître', 2: 'Important', 3: 'Prioritaire' };
export const PRIORITE_TONE = { 1: 'neutral', 2: 'pending', 3: 'alert' };

export const prioriteLabel = (p) => PRIORITE_LABELS[Number(p)] || PRIORITE_LABELS[1];
export const prioriteTone = (p) => PRIORITE_TONE[Number(p)] || 'neutral';

// Actions de l'administrateur sur une fiche, avec le message de confirmation affiché ensuite.
export const FICHE_ACTIONS = {
  brouillon: [
    { action: 'valider', label: 'Valider', primary: true, done: 'La fiche est validée : elle sera proposée aux producteurs.' },
  ],
  validee: [
    {
      action: 'retirer',
      label: 'Retirer',
      done: 'La fiche est retirée : elle n’est plus affichée aux producteurs.',
      confirm: (f) => `Retirer la fiche « ${f.titre} » ? Elle disparaîtra immédiatement des recommandations affichées.`,
    },
  ],
  retiree: [
    { action: 'valider', label: 'Republier', primary: true, done: 'La fiche est de nouveau publiée.' },
    { action: 'brouillon', label: 'Repasser en brouillon', done: 'La fiche est repassée en brouillon.' },
  ],
};

// Ton visuel d'un diagnostic, déduit de l'état technique ET du résultat (sans jamais les confondre).
export function diagnosticTone(d) {
  if (d.etat_traitement === 'error') return 'error';
  if (d.etat_traitement !== 'completed') return 'pending';
  if (d.resultat === 'suspicion_swollen_shoot') return 'alert';
  if (d.resultat === 'sain_selon_modele') return 'ok';
  return 'unknown';
}

export const isRunning = (d) => d && (d.etat_traitement === 'pending' || d.etat_traitement === 'processing');
