// Types partagés par le module IA (fichier séparé pour éviter les imports circulaires).

export const RESULTATS = Object.freeze({
  SAIN: 'sain_selon_modele',
  SUSPICION: 'suspicion_swollen_shoot',
  INDETERMINE: 'indetermine',
});

// Le service est injoignable, en erreur ou non configuré : le diagnostic passera à l'état "error".
export class AiUnavailableError extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}
