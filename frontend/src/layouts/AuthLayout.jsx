import { Outlet } from 'react-router-dom';
import { Camera, History, ShieldCheck } from 'lucide-react';
import Logo from '../components/Logo.jsx';

const POINTS = [
  { icon: Camera, titre: 'Une photo suffit', texte: 'Une feuille, un rameau ou une cabosse, photographiés en plein jour.' },
  { icon: ShieldCheck, titre: 'Des conseils vérifiés', texte: 'Chaque fiche est publiée avec sa source et sa date de validation.' },
  { icon: History, titre: 'Votre suivi', texte: 'Retrouvez l’historique de vos analyses et l’évolution de vos plants.' },
];

export default function AuthLayout() {
  return (
    <div className="auth">
      <aside className="auth-aside">
        <div>
          <span className="brand">
            <Logo size={40} /> COOPAGRI-AZA
          </span>
          <h1>Un avis sur l’état de vos cacaoyers, à partir d’une photo</h1>
          <p>Prenez une photographie de votre plant : l’application vous donne une indication sur la présence possible du swollen shoot.</p>

          <ul className="auth-features">
            {POINTS.map(({ icon: Icon, titre, texte }) => (
              <li key={titre}>
                <span className="auth-feature-icon" aria-hidden="true">
                  <Icon size={19} />
                </span>
                <span>
                  <strong>{titre}</strong>
                  <em>{texte}</em>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <p className="aside-detail">
          Projet académique (mémoire universitaire). COOPAGRI-AZA est un cas d’étude fictif, sans lien avec une coopérative réelle.
        </p>
      </aside>
      <main className="auth-main" id="contenu">
        <div className="auth-card">
          <Outlet />
          <p className="academic-note">
            Projet académique : COOPAGRI-AZA est un cas d’étude fictif. Les résultats sont des indications automatiques, jamais un diagnostic agronomique définitif.
          </p>
        </div>
      </main>
    </div>
  );
}
