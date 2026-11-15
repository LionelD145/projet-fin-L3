import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAuth } from '../hooks/AuthContext.jsx';
import { useToast } from '../hooks/ToastContext.jsx';
import useDocumentTitle from '../hooks/useDocumentTitle.js';
import ErrorNotice from '../components/ErrorNotice.jsx';

// Les règles ci-dessous reprennent celles du serveur (qui les vérifie toujours de son côté).
function validate(v) {
  const e = {};
  if (v.nom.trim().length < 2) e.nom = 'Le nom doit comporter au moins 2 caractères.';
  if (!/^\+?\d{8,15}$/.test(v.telephone.replace(/[\s.\-()]/g, ''))) e.telephone = 'Numéro de téléphone invalide (8 à 15 chiffres).';
  if (v.email.trim() && !/^\S+@\S+\.\S+$/.test(v.email.trim())) e.email = 'Adresse e-mail invalide.';
  if (v.motDePasse.length < 8) e.motDePasse = 'Le mot de passe doit comporter au moins 8 caractères.';
  else if (!/[A-Za-z]/.test(v.motDePasse) || !/\d/.test(v.motDePasse)) e.motDePasse = 'Le mot de passe doit contenir au moins une lettre et un chiffre.';
  if (v.confirmation !== v.motDePasse) e.confirmation = 'Les deux mots de passe ne sont pas identiques.';
  return e;
}

export default function Register() {
  useDocumentTitle('Créer un compte');
  const { register } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [values, setValues] = useState({ nom: '', telephone: '', email: '', motDePasse: '', confirmation: '' });
  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState(null);
  const [busy, setBusy] = useState(false);

  const set = (k) => (e) => setValues((v) => ({ ...v, [k]: e.target.value }));

  async function onSubmit(e) {
    e.preventDefault();
    const found = validate(values);
    setErrors(found);
    setApiError(null);
    if (Object.keys(found).length) return;

    setBusy(true);
    try {
      // Le rôle n'est pas envoyé : le serveur crée toujours un compte producteur.
      await register({
        nom: values.nom.trim(),
        telephone: values.telephone,
        email: values.email.trim() || null,
        mot_de_passe: values.motDePasse,
      });
      toast.success('Votre compte est créé. Bienvenue !');
      navigate('/', { replace: true });
    } catch (err) {
      // Le serveur peut renvoyer des erreurs champ par champ (ex. numéro déjà utilisé).
      const d = err.details || {};
      setErrors({ nom: d.nom, telephone: d.telephone || (err.code === 'TELEPHONE_DEJA_UTILISE' ? err.message : undefined), email: d.email || (err.code === 'EMAIL_DEJA_UTILISE' ? err.message : undefined), motDePasse: d.mot_de_passe });
      if (!['TELEPHONE_DEJA_UTILISE', 'EMAIL_DEJA_UTILISE', 'DONNEES_INVALIDES'].includes(err.code)) setApiError(err);
      setBusy(false);
    }
  }

  const field = (id, label, props, hint) => (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        className="input"
        value={values[props.key]}
        onChange={set(props.key)}
        aria-invalid={!!errors[props.key]}
        aria-describedby={errors[props.key] ? `${id}-err` : hint ? `${id}-hint` : undefined}
        {...props.input}
      />
      {hint && !errors[props.key] && <p id={`${id}-hint`} className="hint">{hint}</p>}
      {errors[props.key] && <p id={`${id}-err`} className="error-text">{errors[props.key]}</p>}
    </div>
  );

  return (
    <>
      <h2>Créer un compte producteur</h2>
      <ErrorNotice error={apiError} />
      <form onSubmit={onSubmit} noValidate>
        {field('nom', 'Nom et prénom', { key: 'nom', input: { type: 'text', autoComplete: 'name' } })}
        {field('telephone', 'Numéro de téléphone', { key: 'telephone', input: { type: 'tel', inputMode: 'tel', autoComplete: 'username' } }, 'Il servira d’identifiant pour vous connecter.')}
        {field('email', 'Adresse e-mail (facultatif)', { key: 'email', input: { type: 'email', autoComplete: 'email' } })}
        {field('pwd', 'Mot de passe', { key: 'motDePasse', input: { type: 'password', autoComplete: 'new-password' } }, '8 caractères minimum, avec au moins une lettre et un chiffre.')}
        {field('pwd2', 'Confirmer le mot de passe', { key: 'confirmation', input: { type: 'password', autoComplete: 'new-password' } })}
        <button className="btn btn-block" type="submit" disabled={busy}>
          {busy && <Loader2 className="spin" size={20} aria-hidden />}
          Créer mon compte
        </button>
      </form>
      <p style={{ marginTop: 20 }}>
        Déjà un compte ? <Link to="/connexion">Se connecter</Link>
      </p>
      <p>
        Vous êtes agent ? <Link to="/inscription-agent">Demander un compte agent</Link>
      </p>
    </>
  );
}
