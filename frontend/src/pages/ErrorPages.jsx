import { Link } from 'react-router-dom';
import { Compass, ShieldX } from 'lucide-react';
import { useAuth } from '../hooks/AuthContext.jsx';
import EmptyState from '../components/EmptyState.jsx';
import { homePathFor } from '../components/ProtectedRoute.jsx';

function Home() {
  const { user } = useAuth();
  return (
    <Link to={homePathFor(user)} className="btn">
      Retour à l’accueil
    </Link>
  );
}

export function Forbidden() {
  return (
    <EmptyState icon={ShieldX} title="Accès non autorisé" action={<Home />}>
      Votre compte n’a pas le droit d’ouvrir cette page.
    </EmptyState>
  );
}

export function NotFound() {
  return (
    <EmptyState icon={Compass} title="Page introuvable" action={<Home />}>
      L’adresse demandée n’existe pas ou a changé.
    </EmptyState>
  );
}
