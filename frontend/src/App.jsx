import { Navigate, Route, Routes } from 'react-router-dom';
import { useAuth } from './hooks/AuthContext.jsx';
import ProtectedRoute, { homePathFor } from './components/ProtectedRoute.jsx';
import AuthLayout from './layouts/AuthLayout.jsx';
import AppLayout from './layouts/AppLayout.jsx';
import Spinner from './components/Spinner.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import RegisterAgent from './pages/RegisterAgent.jsx';
import AdminAgents from './pages/AdminAgents.jsx';
import AdminFiches from './pages/AdminFiches.jsx';
import ProducerDashboard from './pages/ProducerDashboard.jsx';
import NewDiagnostic from './pages/NewDiagnostic.jsx';
import DiagnosticView from './pages/DiagnosticView.jsx';
import History from './pages/History.jsx';
import Profile from './pages/Profile.jsx';
import Fiches from './pages/Fiches.jsx';
import AgentDashboard from './pages/AgentDashboard.jsx';
import AgentDiagnostics from './pages/AgentDiagnostics.jsx';
import AgentDiagnosticDetail from './pages/AgentDiagnosticDetail.jsx';
import { Forbidden, NotFound } from './pages/ErrorPages.jsx';

// Un utilisateur déjà connecté qui ouvre /connexion est renvoyé vers son espace.
function PublicOnly({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <Spinner label="Chargement…" />;
  if (user) return <Navigate to={homePathFor(user)} replace />;
  return children;
}

export default function App() {
  return (
    <Routes>
      <Route element={<PublicOnly><AuthLayout /></PublicOnly>}>
        <Route path="/connexion" element={<Login />} />
        <Route path="/inscription" element={<Register />} />
        <Route path="/inscription-agent" element={<RegisterAgent />} />
      </Route>

      <Route element={<ProtectedRoute />}>
        <Route element={<AppLayout />}>
          <Route path="/profil" element={<Profile />} />
          <Route path="/fiches" element={<Fiches />} />
          <Route path="/acces-refuse" element={<Forbidden />} />

          <Route element={<ProtectedRoute role="PRODUCTEUR" />}>
            <Route path="/" element={<ProducerDashboard />} />
            <Route path="/diagnostics/nouveau" element={<NewDiagnostic />} />
            {/* Page de résultat (juste après l'envoi) et détail (depuis l'historique) : même contenu. */}
            <Route path="/diagnostics/:id/resultat" element={<DiagnosticView fresh />} />
            <Route path="/diagnostics/:id" element={<DiagnosticView />} />
            <Route path="/historique" element={<History />} />
          </Route>

          <Route element={<ProtectedRoute role="ADMIN" />}>
            <Route path="/admin" element={<AdminAgents />} />
          </Route>

          <Route element={<ProtectedRoute role="AGENT" />}>
            <Route path="/agent" element={<AgentDashboard />} />
            <Route path="/agent/diagnostics" element={<AgentDiagnostics />} />
            <Route path="/agent/diagnostics/:id" element={<AgentDiagnosticDetail />} />
            <Route path="/agent/fiches" element={<AdminFiches />} />
          </Route>

          <Route path="*" element={<NotFound />} />
        </Route>
      </Route>

      <Route path="*" element={<Navigate to="/connexion" replace />} />
    </Routes>
  );
}
