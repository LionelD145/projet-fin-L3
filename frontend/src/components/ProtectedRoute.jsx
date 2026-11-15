import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../hooks/AuthContext.jsx';
import Spinner from './Spinner.jsx';

// Protège un groupe de pages. Le contrôle réel des droits reste fait par le serveur :
// ceci évite seulement d'afficher à l'utilisateur des pages qu'il ne pourrait pas utiliser.
export default function ProtectedRoute({ role }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <Spinner label="Vérification de votre session…" />;
  if (!user) return <Navigate to="/connexion" replace state={{ from: location.pathname }} />;
  if (role && user.role !== role) {
    // Un agent qui ouvre l'accueil des producteurs est simplement renvoyé vers son propre espace.
    if (location.pathname === '/') return <Navigate to={homePathFor(user)} replace />;
    return <Navigate to="/acces-refuse" replace />;
  }
  return <Outlet />;
}

export function homePathFor(user) {
  if (user?.role === 'ADMIN') return '/admin';
  return user?.role === 'AGENT' ? '/agent' : '/';
}
