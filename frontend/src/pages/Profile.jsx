import { useState } from 'react';
import { Loader2, LogOut } from 'lucide-react';
import { api } from '../services/api.js';
import { useAuth } from '../hooks/AuthContext.jsx';
import { useToast } from '../hooks/ToastContext.jsx';
import useDocumentTitle from '../hooks/useDocumentTitle.js';
import PageHeader from '../components/PageHeader.jsx';
import ErrorNotice from '../components/ErrorNotice.jsx';
import Avatar from '../components/Avatar.jsx';
import { formatDateTime, ROLE_LABELS } from '../utils/format.js';

export default function Profile() {
  useDocumentTitle('Mon profil');
  const { user, setUser, logout } = useAuth();
  const toast = useToast();
  const [nom, setNom] = useState(user.nom);
  const [email, setEmail] = useState(user.email || '');
  const [errors, setErrors] = useState({});
  const [apiError, setApiError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    const found = {};
    if (nom.trim().length < 2) found.nom = 'Le nom doit comporter au moins 2 caractères.';
    if (email.trim() && !/^\S+@\S+\.\S+$/.test(email.trim())) found.email = 'Adresse e-mail invalide.';
    setErrors(found);
    setApiError(null);
    if (Object.keys(found).length) return;

    setBusy(true);
    try {
      // Seuls le nom et l'e-mail sont envoyés : le rôle et le téléphone ne sont pas modifiables ici.
      const r = await api.updateMe({ nom: nom.trim(), email: email.trim() || null });
      setUser(r.data.user);
      toast.success('Votre profil est mis à jour.');
    } catch (err) {
      const d = err.details || {};
      setErrors({ nom: d.nom, email: d.email || (err.code === 'EMAIL_DEJA_UTILISE' ? err.message : undefined) });
      if (!['DONNEES_INVALIDES', 'EMAIL_DEJA_UTILISE'].includes(err.code)) setApiError(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PageHeader title="Mon profil" description="Vos informations de compte et vos préférences de contact." />

      <section className="panel profile-panel">
        <div className="profile-identity">
          <Avatar nom={user.nom} size={64} />
          <div>
            <h2>{user.nom}</h2>
            <p className="profile-role">{ROLE_LABELS[user.role] || user.role}</p>
          </div>
        </div>
        <dl className="facts">
          <div>
            <dt>Téléphone (identifiant)</dt>
            <dd>{user.telephone}</dd>
          </div>
          <div>
            <dt>Rôle</dt>
            <dd>{ROLE_LABELS[user.role] || user.role}</dd>
          </div>
          <div>
            <dt>Compte créé le</dt>
            <dd>{formatDateTime(user.date_creation)}</dd>
          </div>
        </dl>
      </section>

      <section className="panel">
        <h2>Modifier mes informations</h2>
        <ErrorNotice error={apiError} />
        <form onSubmit={onSubmit} noValidate>
          <div className="field">
            <label htmlFor="nom">Nom et prénom</label>
            <input id="nom" className="input" value={nom} onChange={(e) => setNom(e.target.value)} aria-invalid={!!errors.nom} autoComplete="name" />
            {errors.nom && <p className="error-text">{errors.nom}</p>}
          </div>
          <div className="field">
            <label htmlFor="email">Adresse e-mail (facultatif)</label>
            <input id="email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!errors.email} autoComplete="email" />
            {errors.email && <p className="error-text">{errors.email}</p>}
          </div>
          <button className="btn" type="submit" disabled={busy}>
            {busy && <Loader2 className="spin" size={20} aria-hidden />}
            Enregistrer
          </button>
        </form>
      </section>

      <button type="button" className="btn btn-secondary" onClick={() => logout()}>
        <LogOut size={20} aria-hidden /> Se déconnecter
      </button>
    </>
  );
}
