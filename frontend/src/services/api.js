// Client HTTP unique de l'application. Toutes les requêtes passent par ici :
//  - cookie de session envoyé automatiquement (credentials: 'include') ;
//  - en-tête de sécurité X-Requested-With exigé par l'API pour les requêtes qui modifient des données ;
//  - erreurs converties en ApiError avec un message déjà lisible par l'utilisateur ;
//  - session expirée (401) signalée à toute l'application par l'événement "auth:expired".
const BASE = '/api';
const SECURITY_HEADER = { 'X-Requested-With': 'COOPAGRI' };

export class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const NETWORK_MESSAGE =
  'Impossible de joindre le serveur. Vérifiez votre connexion internet puis réessayez.';

function toApiError(status, json) {
  const e = json?.error;
  return new ApiError(status, e?.code || 'ERREUR', e?.message || 'Une erreur est survenue.', e?.details);
}

// Les 401 de ces routes sont normaux (pas encore connecté, mauvais mot de passe) : pas d'alerte de session.
const SILENT_401 = ['/auth/login', '/auth/register', '/auth/register-agent', '/auth/me'];

function notifyIfSessionLost(path, err) {
  if (err.status === 401 && !SILENT_401.includes(path)) {
    window.dispatchEvent(new CustomEvent('auth:expired', { detail: { code: err.code } }));
  }
}

async function request(method, path, { body, signal } = {}) {
  const headers = { ...SECURITY_HEADER };
  let payload;
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }
  let res;
  try {
    res = await fetch(BASE + path, { method, headers, body: payload, credentials: 'include', signal });
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new ApiError(0, 'RESEAU', NETWORK_MESSAGE);
  }
  let json = null;
  try {
    json = await res.json();
  } catch {
    /* réponse vide ou non JSON */
  }
  if (!res.ok) {
    const err = toApiError(res.status, json);
    notifyIfSessionLost(path, err);
    throw err;
  }
  return json;
}

const qs = (params = {}) => {
  const p = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== '') p.set(k, v);
  });
  const s = p.toString();
  return s ? `?${s}` : '';
};

// Envoi d'image avec progression réelle (fetch ne sait pas la mesurer, XMLHttpRequest oui).
function uploadImage(file, onProgress, extra = {}) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${BASE}/diagnostics`);
    xhr.withCredentials = true;
    xhr.setRequestHeader('X-Requested-With', SECURITY_HEADER['X-Requested-With']);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total);
    };
    xhr.onerror = () => reject(new ApiError(0, 'RESEAU', NETWORK_MESSAGE));
    xhr.onabort = () => reject(new ApiError(0, 'ANNULE', "L'envoi a été annulé."));
    xhr.ontimeout = () => reject(new ApiError(0, 'RESEAU', NETWORK_MESSAGE));
    xhr.onload = () => {
      let json = null;
      try {
        json = JSON.parse(xhr.responseText);
      } catch {
        /* ignoré */
      }
      if (xhr.status >= 200 && xhr.status < 300) return resolve(json);
      const err = toApiError(xhr.status, json);
      notifyIfSessionLost('/diagnostics', err);
      reject(err);
    };
    const form = new FormData();
    form.append('image', file);
    Object.entries(extra).forEach(([cle, valeur]) => {
      if (valeur !== null && valeur !== undefined && valeur !== '') form.append(cle, valeur);
    });
    xhr.send(form);
  });
}

export const api = {
  login: (telephone, mot_de_passe) => request('POST', '/auth/login', { body: { telephone, mot_de_passe } }),
  register: (payload) => request('POST', '/auth/register', { body: payload }),
  registerAgent: (payload) => request('POST', '/auth/register-agent', { body: payload }),
  logout: () => request('POST', '/auth/logout', { body: {} }),
  me: () => request('GET', '/auth/me'),
  updateMe: (payload) => request('PATCH', '/auth/me', { body: payload }),
  aiStatus: () => request('GET', '/ai/status'),

  createDiagnostic: uploadImage,
  listDiagnostics: (params, signal) => request('GET', `/diagnostics${qs(params)}`, { signal }),
  getDiagnostic: (id, signal) => request('GET', `/diagnostics/${id}`, { signal }),

  listFiches: (params, signal) => request('GET', `/recommendations${qs(params)}`, { signal }),

  producerDashboard: (signal) => request('GET', '/dashboard/producer', { signal }),
  agentDashboard: (signal) => request('GET', '/dashboard/agent', { signal }),

  agentListDiagnostics: (params, signal) => request('GET', `/agent/diagnostics${qs(params)}`, { signal }),
  agentGetDiagnostic: (id, signal) => request('GET', `/agent/diagnostics/${id}`, { signal }),

  adminSummary: (signal) => request('GET', '/admin/summary', { signal }),
  adminListAgents: (params, signal) => request('GET', `/admin/agents${qs(params)}`, { signal }),
  adminDecideAgent: (id, action) => request('PATCH', `/admin/agents/${id}`, { body: { action } }),

  // Référentiel de recommandations (administrateur).
  adminFichesSummary: (signal) => request('GET', '/admin/fiches/summary', { signal }),
  adminListFiches: (params, signal) => request('GET', `/admin/fiches${qs(params)}`, { signal }),
  adminCreateFiche: (payload) => request('POST', '/admin/fiches', { body: payload }),
  adminUpdateFiche: (id, payload) => request('PATCH', `/admin/fiches/${id}`, { body: payload }),
  adminDecideFiche: (id, action) => request('POST', `/admin/fiches/${id}/decision`, { body: { action } }),
  adminMaladies: (signal) => request('GET', '/admin/maladies', { signal }),
};
