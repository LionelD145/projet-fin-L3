import { useEffect, useRef, useState } from 'react';
import { Loader2, Save, X } from 'lucide-react';
import { api } from '../services/api.js';
import ErrorNotice from './ErrorNotice.jsx';
import { CATEGORIE_LABELS, CATEGORIE_HINTS, PRIORITE_LABELS } from '../utils/format.js';

const CATEGORIES = ['action', 'surveillance', 'prevention', 'information'];
const PRIORITES = [3, 2, 1]; // affichage : du plus urgent au plus général

const vide = {
  titre: '',
  description: '',
  precautions: '',
  categorie: 'information',
  priorite: '1',
  id_maladie: '',
  source_reference: '',
  date_validation: '',
  statut_validation: 'brouillon',
};

const dateCourte = (iso) => (iso ? String(iso).slice(0, 10) : '');

function depuisFiche(fiche) {
  if (!fiche) return { ...vide };
  return {
    titre: fiche.titre || '',
    description: fiche.description || '',
    precautions: fiche.precautions || '',
    categorie: fiche.categorie || 'information',
    priorite: String(fiche.priorite || 1),
    id_maladie: fiche.maladie_id ? String(fiche.maladie_id) : '',
    source_reference: fiche.source_reference || '',
    date_validation: dateCourte(fiche.date_validation),
    statut_validation: fiche.statut_validation === 'validee' ? 'validee' : 'brouillon',
  };
}

// Formulaire de création / modification d'une fiche. Les règles reproduisent celles du serveur :
// une fiche publiée doit impérativement citer une source et une date de validation.
export default function FicheForm({ fiche, maladies = [], onSaved, onCancel }) {
  const estValidee = fiche?.statut_validation === 'validee';
  const [values, setValues] = useState(() => depuisFiche(fiche));
  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState(null);
  const [busy, setBusy] = useState(false);
  const panelRef = useRef(null);
  const titreRef = useRef(null);

  // Le formulaire peut s'ouvrir alors qu'on se trouve plus bas dans la liste : on l'amène à
  // l'écran et on place le curseur sur le titre (au clavier, on peut taper immédiatement).
  useEffect(() => {
    panelRef.current?.scrollIntoView({ block: 'start' });
    titreRef.current?.focus({ preventScroll: true });
  }, []);

  const set = (key) => (e) => setValues((v) => ({ ...v, [key]: e.target.value }));
  const statutCible = fiche ? (estValidee ? 'validee' : fiche.statut_validation) : values.statut_validation;

  function validate() {
    const e = {};
    if (values.titre.trim().length < 4) e.titre = 'Le titre doit comporter au moins 4 caractères.';
    if (values.description.trim().length < 10) e.description = 'Décrivez le conseil en au moins 10 caractères.';
    if (statutCible === 'validee') {
      if (!values.source_reference.trim()) e.source_reference = 'Une fiche publiée doit citer sa source.';
      if (!values.date_validation) e.date_validation = 'Une fiche publiée doit porter une date de validation.';
    }
    return e;
  }

  async function onSubmit(e) {
    e.preventDefault();
    const found = validate();
    setErrors(found);
    setApiError(null);
    if (Object.keys(found).length) return;

    const payload = {
      titre: values.titre.trim(),
      description: values.description.trim(),
      precautions: values.precautions.trim() || null,
      categorie: values.categorie,
      priorite: Number(values.priorite),
      id_maladie: values.id_maladie ? Number(values.id_maladie) : null,
      source_reference: values.source_reference.trim() || null,
      date_validation: values.date_validation || null,
    };
    if (!fiche) payload.statut_validation = statutCible;

    setBusy(true);
    try {
      const r = fiche ? await api.adminUpdateFiche(fiche.id, payload) : await api.adminCreateFiche(payload);
      onSaved(r.data.fiche, { creation: !fiche });
    } catch (err) {
      const d = err.details || {};
      setErrors({
        titre: d.titre,
        description: d.description,
        source_reference: d.source_reference,
        date_validation: d.date_validation,
        id_maladie: d.id_maladie,
      });
      setApiError(err);
    } finally {
      setBusy(false);
    }
  }

  const champErreur = (key) => (errors[key] ? <p id={`fiche-${key}-err`} className="error-text">{errors[key]}</p> : null);
  const describedBy = (key) => (errors[key] ? `fiche-${key}-err` : undefined);

  return (
    <section className="panel fiche-form-panel" aria-labelledby="fiche-form-title" ref={panelRef}>
      <div className="panel-head">
        <div>
          <h2 id="fiche-form-title">{fiche ? 'Modifier la fiche' : 'Nouvelle fiche de recommandation'}</h2>
          <p className="panel-sub">
            {fiche
              ? `Statut actuel : ${fiche.statut_validation === 'validee' ? 'validée' : fiche.statut_validation === 'retiree' ? 'retirée' : 'brouillon'}.`
              : 'Rédigez le conseil, rattachez-le à une maladie ou laissez-le général, puis décidez de le publier.'}
          </p>
        </div>
        <button type="button" className="icon-btn" onClick={onCancel} aria-label="Fermer le formulaire">
          <X size={22} aria-hidden />
        </button>
      </div>

      <ErrorNotice error={apiError} />

      <form onSubmit={onSubmit} noValidate>
        <div className="form-grid">
          <div className="field field-wide">
            <label htmlFor="fiche-titre">
              Titre du conseil <span className="req" aria-hidden="true">*</span>
            </label>
            <input
              id="fiche-titre"
              className="input"
              ref={titreRef}
              value={values.titre}
              onChange={set('titre')}
              maxLength={200}
              aria-invalid={!!errors.titre}
              aria-describedby={describedBy('titre')}
              placeholder="Ex. Refaire une photo du même plant dans quelques jours"
            />
            {champErreur('titre')}
          </div>

          <div className="field">
            <label htmlFor="fiche-maladie">Maladie concernée</label>
            <select id="fiche-maladie" className="input" value={values.id_maladie} onChange={set('id_maladie')} aria-describedby="fiche-maladie-hint">
              <option value="">Conseil général (toutes maladies)</option>
              {maladies.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nom}
                </option>
              ))}
            </select>
            <p id="fiche-maladie-hint" className="hint">
              Un conseil rattaché à une maladie n’est proposé qu’aux diagnostics de cette maladie.
            </p>
            {champErreur('id_maladie')}
          </div>

          <div className="field">
            <label htmlFor="fiche-categorie">Catégorie</label>
            <select id="fiche-categorie" className="input" value={values.categorie} onChange={set('categorie')}>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {CATEGORIE_LABELS[c]}
                </option>
              ))}
            </select>
            <p className="hint">{CATEGORIE_HINTS[values.categorie]}</p>
          </div>

          <div className="field field-wide">
            <label htmlFor="fiche-description">
              Contenu du conseil <span className="req" aria-hidden="true">*</span>
            </label>
            <textarea
              id="fiche-description"
              className="input textarea"
              rows={4}
              value={values.description}
              onChange={set('description')}
              maxLength={5000}
              aria-invalid={!!errors.description}
              aria-describedby={describedBy('description')}
              placeholder="Décrivez ce que le producteur doit faire ou comprendre."
            />
            {champErreur('description')}
          </div>

          <div className="field field-wide">
            <label htmlFor="fiche-precautions">Précautions (facultatif)</label>
            <textarea
              id="fiche-precautions"
              className="input textarea"
              rows={2}
              value={values.precautions}
              onChange={set('precautions')}
              maxLength={2000}
              placeholder="Ce qu’il ne faut pas faire, limites du conseil…"
            />
          </div>

          <div className="field">
            <label htmlFor="fiche-source">
              Source de référence {statutCible === 'validee' && <span className="req" aria-hidden="true">*</span>}
            </label>
            <input
              id="fiche-source"
              className="input"
              value={values.source_reference}
              onChange={set('source_reference')}
              maxLength={500}
              aria-invalid={!!errors.source_reference}
              aria-describedby={describedBy('source_reference')}
              placeholder="Ouvrage, fiche technique, personne consultée…"
            />
            {champErreur('source_reference')}
          </div>

          <div className="field">
            <label htmlFor="fiche-date">
              Date de validation {statutCible === 'validee' && <span className="req" aria-hidden="true">*</span>}
            </label>
            <input
              id="fiche-date"
              type="date"
              className="input"
              value={values.date_validation}
              onChange={set('date_validation')}
              aria-invalid={!!errors.date_validation}
              aria-describedby={describedBy('date_validation')}
            />
            {champErreur('date_validation')}
          </div>
        </div>

        <fieldset className="choice-field">
          <legend>Priorité d’affichage</legend>
          <div className="choice-row">
            {PRIORITES.map((p) => (
              <label key={p} className={`choice ${values.priorite === String(p) ? 'is-selected' : ''}`}>
                <input
                  type="radio"
                  name="priorite"
                  value={p}
                  checked={values.priorite === String(p)}
                  onChange={set('priorite')}
                />
                <span>
                  <strong>{p} · {PRIORITE_LABELS[p]}</strong>
                </span>
              </label>
            ))}
          </div>
          <p className="hint">Les conseils les plus prioritaires apparaissent en premier chez le producteur.</p>
        </fieldset>

        {!fiche && (
          <fieldset className="choice-field">
            <legend>Après enregistrement</legend>
            <div className="choice-row">
              <label className={`choice ${values.statut_validation === 'brouillon' ? 'is-selected' : ''}`}>
                <input
                  type="radio"
                  name="statut"
                  value="brouillon"
                  checked={values.statut_validation === 'brouillon'}
                  onChange={set('statut_validation')}
                />
                <span>
                  <strong>Garder en brouillon</strong>
                  <em>Invisible pour les producteurs.</em>
                </span>
              </label>
              <label className={`choice ${values.statut_validation === 'validee' ? 'is-selected' : ''}`}>
                <input
                  type="radio"
                  name="statut"
                  value="validee"
                  checked={values.statut_validation === 'validee'}
                  onChange={set('statut_validation')}
                />
                <span>
                  <strong>Publier tout de suite</strong>
                  <em>Source et date de validation obligatoires.</em>
                </span>
              </label>
            </div>
          </fieldset>
        )}

        <div className="form-actions">
          <button type="submit" className="btn" disabled={busy}>
            {busy ? <Loader2 className="spin" size={20} aria-hidden /> : <Save size={20} aria-hidden />}
            {fiche ? 'Enregistrer les modifications' : 'Enregistrer la fiche'}
          </button>
          <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={busy}>
            Annuler
          </button>
        </div>
      </form>
    </section>
  );
}
