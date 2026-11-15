import { NavLink, Outlet, useLocation } from 'react-router-dom';
import {
  Camera,
  History,
  LayoutDashboard,
  UserRound,
  LogOut,
  BookOpenCheck,
  ScanSearch,
  UserCheck,
  ClipboardList,
} from 'lucide-react';
import { useAuth } from '../hooks/AuthContext.jsx';
import { useToast } from '../hooks/ToastContext.jsx';
import Logo from '../components/Logo.jsx';
import Avatar from '../components/Avatar.jsx';
import ErrorBoundary from '../components/ErrorBoundary.jsx';
import { ROLE_LABELS } from '../utils/format.js';

// Navigation selon le rôle : producteur, agent et administrateur ne voient pas les mêmes entrées.
const NAV = {
  PRODUCTEUR: [
    { to: '/', label: 'Accueil', short: 'Accueil', icon: LayoutDashboard, end: true },
    { to: '/diagnostics/nouveau', label: 'Nouveau diagnostic', short: 'Photo', icon: Camera, primary: true },
    { to: '/historique', label: 'Historique', short: 'Historique', icon: History },
    { to: '/fiches', label: 'Recommandations', short: 'Conseils', icon: BookOpenCheck },
    { to: '/profil', label: 'Mon profil', short: 'Profil', icon: UserRound },
  ],
  AGENT: [
    { to: '/agent', label: 'Tableau de bord', short: 'Accueil', icon: LayoutDashboard, end: true },
    { to: '/agent/diagnostics', label: 'Diagnostics à suivre', short: 'À suivre', icon: ScanSearch },
    { to: '/fiches', label: 'Fiches agronomiques', short: 'Fiches', icon: BookOpenCheck },
    { to: '/profil', label: 'Mon profil', short: 'Profil', icon: UserRound },
  ],
  ADMIN: [
    { to: '/admin', label: 'Comptes agents', short: 'Agents', icon: UserCheck, end: true },
    { to: '/admin/fiches', label: 'Recommandations', short: 'Conseils', icon: ClipboardList },
    { to: '/profil', label: 'Mon profil', short: 'Profil', icon: UserRound },
  ],
};

// Page courante (pour rappeler où l'on se trouve sous le titre de marque sur mobile).
function currentLabel(items, pathname) {
  const exact = items.find((i) => i.to === pathname);
  if (exact) return exact.label;
  const prefix = [...items].sort((a, b) => b.to.length - a.to.length).find((i) => i.to !== '/' && pathname.startsWith(i.to));
  return prefix?.label || '';
}

export default function AppLayout() {
  const { user, logout } = useAuth();
  const toast = useToast();
  const { pathname } = useLocation();
  const items = NAV[user.role] || [];
  const pageLabel = currentLabel(items, pathname);

  async function onLogout() {
    try {
      await logout();
      toast.success('Vous êtes déconnecté.');
    } catch {
      toast.error('La déconnexion a échoué. Réessayez.');
    }
  }

  return (
    <div className="shell">
      <a className="skip-link" href="#contenu">
        Aller au contenu
      </a>

      <aside className="sidebar">
        <span className="brand brand-side">
          <Logo /> COOPAGRI-AZA
        </span>

        <nav aria-label="Navigation principale">
          <p className="nav-label">Espace {ROLE_LABELS[user.role] || user.role}</p>
          {items.map(({ to, label, icon: Icon, end, primary }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              className={({ isActive }) => ['nav-item', primary ? 'nav-primary' : '', isActive ? 'active' : ''].filter(Boolean).join(' ')}
            >
              <Icon size={21} aria-hidden />
              <span>{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="me">
          <div className="me-id">
            <Avatar nom={user.nom} size={42} tone="pod" />
            <div>
              <strong>{user.nom}</strong>
              <span>{ROLE_LABELS[user.role] || user.role}</span>
            </div>
          </div>
          <button type="button" className="btn btn-ghost btn-small" onClick={onLogout}>
            <LogOut size={17} aria-hidden /> Se déconnecter
          </button>
        </div>
      </aside>

      <div className="content">
        <header className="topbar">
          <span className="brand">
            <Logo size={30} />
            <span className="brand-text">
              COOPAGRI-AZA
              {pageLabel && <small>{pageLabel}</small>}
            </span>
          </span>
          <div className="topbar-actions">
            <NavLink to="/profil" className="topbar-avatar" aria-label="Mon profil">
              <Avatar nom={user.nom} size={34} tone="pod" />
            </NavLink>
            <button type="button" className="icon-btn icon-btn-light" onClick={onLogout} aria-label="Se déconnecter">
              <LogOut size={21} aria-hidden />
            </button>
          </div>
        </header>

        <main className="main" id="contenu" tabIndex={-1}>
          <ErrorBoundary resetKey={pathname}>
            <Outlet />
          </ErrorBoundary>
          <footer className="site-foot">
            <span>COOPAGRI-AZA · Projet académique, cas d’étude</span>
            <span>Les résultats sont des indications, jamais un diagnostic définitif.</span>
          </footer>
        </main>
      </div>

      <nav className="tabbar" aria-label="Navigation principale (mobile)">
        {items.map(({ to, short, icon: Icon, end, primary }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) => ['tab', isActive ? 'active' : '', primary ? 'tab-primary' : ''].filter(Boolean).join(' ')}
          >
            <span className="tab-icon">
              <Icon size={primary ? 23 : 21} aria-hidden />
            </span>
            <span className="tab-label">{short}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
