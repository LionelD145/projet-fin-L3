import { useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Clock, Loader2, KeyRound } from 'lucide-react';
import { useAuth } from '../hooks/AuthContext.jsx';
import useDocumentTitle from '../hooks/useDocumentTitle.js';
import ErrorNotice from '../components/ErrorNotice.jsx';
import { homePathFor } from '../components/ProtectedRoute.jsx';

// Comptes fictifs créés par « npm run db:init -- --seed ». Affichés uniquement en développement,
// pour que la démonstration du mémoire soit immédiatement utilisable.
const COMPTES_DEMO = [
  { role: 'Producteur', tel: '0100000001' },
  { role: 'Agent', tel: '0100000002' },
  { role: 'Administrateur', tel: '0100000009' },
];

export default function Login() {
  useDocumentTitle('Connexion');
  const { login, sessionMessage } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [telephone, setTelephone] = useState('');
  const [motDePasse, setMotDePasse] = useState('');
  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    const next = {};
    if (!/^\+?\d[\d\s.\-()]{7,19}$/.test(telephone.trim())) next.telephone = 'Saisissez votre numéro de téléphone (8 chiffres au minimum).';
    if (!motDePasse) next.motDePasse = 'Saisissez votre mot de passe.';
    setErrors(next);
    setApiError(null);
    if (Object.keys(next).length) return;

    setBusy(true);
    try {
      const user = await login(telephone, motDePasse);
      const from = location.state?.from;
      navigate(from && from !== '/connexion' ? from : homePathFor(user), { replace: true });
    } catch (err) {
      setApiError(err);
      setBusy(false);
    }
  }

  return (
    <>
      <h2>Connexion</h2>
      {sessionMessage && (
        <div className="notice notice-warn" role="status">
          <p>{sessionMessage}</p>
        </div>
      )}
      {apiError && ['COMPTE_EN_ATTENTE', 'COMPTE_REFUSE'].includes(apiError.code) ? (
        <div className="notice notice-info" role="status">
          <Clock size={22} aria-hidden />
          <div>
            <p>
              <strong>{apiError.code === 'COMPTE_EN_ATTENTE' ? 'Compte en attente de validation' : 'Demande non acceptée'}</strong>
              {apiError.message}
            </p>
          </div>
        </div>
      ) : (
        <ErrorNotice error={apiError} />
      )}
      <form onSubmit={onSubmit} noValidate>
        <div className="field">
          <label htmlFor="tel">Numéro de téléphone</label>
          <input
            id="tel"
            className="input"
            type="tel"
            inputMode="tel"
            autoComplete="username"
            value={telephone}
            onChange={(e) => setTelephone(e.target.value)}
            aria-invalid={!!errors.telephone}
            aria-describedby={errors.telephone ? 'tel-err' : undefined}
          />
          {errors.telephone && <p id="tel-err" className="error-text">{errors.telephone}</p>}
        </div>
        <div className="field">
          <label htmlFor="pwd">Mot de passe</label>
          <input
            id="pwd"
            className="input"
            type="password"
            autoComplete="current-password"
            value={motDePasse}
            onChange={(e) => setMotDePasse(e.target.value)}
            aria-invalid={!!errors.motDePasse}
            aria-describedby={errors.motDePasse ? 'pwd-err' : undefined}
          />
          {errors.motDePasse && <p id="pwd-err" className="error-text">{errors.motDePasse}</p>}
        </div>
        <button className="btn btn-block" type="submit" disabled={busy}>
          {busy && <Loader2 className="spin" size={20} aria-hidden />}
          Se connecter
        </button>
      </form>
      <p style={{ marginTop: 20 }}>
        Pas encore de compte ? <Link to="/inscription">Créer un compte producteur</Link>
      </p>
      <p>
        Vous êtes agent ? <Link to="/inscription-agent">Demander un compte agent</Link>
      </p>

      {import.meta.env.DEV && (
        <details className="demo-accounts">
          <summary>
            <KeyRound size={16} aria-hidden /> Comptes de démonstration (développement)
          </summary>
          <p className="hint">
            Base de démonstration uniquement. Mot de passe commun : <code>Demo#2026</code>
          </p>
          <ul>
            {COMPTES_DEMO.map((c) => (
              <li key={c.tel}>
                <span>{c.role}</span>
                <button
                  type="button"
                  className="link-button"
                  onClick={() => {
                    setTelephone(c.tel);
                    setMotDePasse('Demo#2026');
                  }}
                >
                  {c.tel}
                </button>
              </li>
            ))}
          </ul>
          <p className="hint">Cliquez sur un numéro pour préremplir le formulaire.</p>
        </details>
      )}
    </>
  );
}
