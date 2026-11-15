// Erreur "attendue" avec un code HTTP, un code métier stable et un message en français
// destiné à l'utilisateur. Le frontend s'appuie sur "code", pas sur le texte du message.
export class HttpError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

// Permet d'écrire des contrôleurs async sans try/catch : les erreurs vont au gestionnaire central.
export const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
