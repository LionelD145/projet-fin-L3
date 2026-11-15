import { Link } from 'react-router-dom';
import { Bell, BellOff, ScanSearch, AlertTriangle, HelpCircle, WifiOff } from 'lucide-react';
import { api } from '../services/api.js';
import { useAsync } from '../hooks/useAsync.js';
import { useAuth } from '../hooks/AuthContext.jsx';
import useDocumentTitle from '../hooks/useDocumentTitle.js';
import PageHeader from '../components/PageHeader.jsx';
import ErrorNotice from '../components/ErrorNotice.jsx';
import EmptyState from '../components/EmptyState.jsx';
import DiagnosticList from '../components/DiagnosticList.jsx';
import { SkeletonCards } from '../components/Skeleton.jsx';

export default function AgentDashboard() {
  useDocumentTitle('Tableau de bord');
  const { user } = useAuth();
  const { data, error, loading, reload } = useAsync((signal) => api.agentDashboard(signal), []);
  const d = data?.data;

  return (
    <>
      <PageHeader
        eyebrow="Espace agent"
        title={`Bonjour, ${user.nom}`}
        description="Les diagnostics qui demandent votre attention."
        actions={
          <Link to="/agent/diagnostics" className="btn">
            <ScanSearch size={20} aria-hidden /> Diagnostics à suivre
          </Link>
        }
      />

      {loading && !d && <SkeletonCards count={2} />}
      <ErrorNotice error={error} onRetry={reload} />

      {d && (
        <>
          <h2 className="section-title">
            <Bell size={20} aria-hidden /> Alertes des 7 derniers jours
          </h2>
          {d.alertes.length === 0 ? (
            <p className="mini-empty mini-empty-inline">
              <BellOff size={20} aria-hidden /> Aucune alerte sur les 7 derniers jours.
            </p>
          ) : (
            <ul className="alerts">
              {d.alertes.map((a) => (
                <li key={a.type} className={a.niveau}>
                  <Bell size={22} aria-hidden />
                  <span>{a.message}</span>
                </li>
              ))}
            </ul>
          )}

          <div className="figures figures-3">
            <div className={`figure ${d.a_suivre.suspicions ? 'is-alert' : ''}`}>
              <span className="figure-icon tone-alert" aria-hidden="true">
                <AlertTriangle size={20} />
              </span>
              <strong>{d.a_suivre.suspicions}</strong>
              <span>suspicion(s) de swollen shoot</span>
            </div>
            <div className="figure">
              <span className="figure-icon tone-info" aria-hidden="true">
                <HelpCircle size={20} />
              </span>
              <strong>{d.a_suivre.indetermines}</strong>
              <span>résultat(s) indéterminé(s)</span>
            </div>
            <div className="figure">
              <span className="figure-icon tone-neutral" aria-hidden="true">
                <WifiOff size={20} />
              </span>
              <strong>{d.a_suivre.erreurs}</strong>
              <span>analyse(s) en échec technique</span>
            </div>
          </div>

          <div className="section-head">
            <h2>Derniers diagnostics à suivre</h2>
            <Link to="/agent/diagnostics">Tout voir</Link>
          </div>
          {d.diagnostics_a_suivre_recents.length === 0 ? (
            <EmptyState icon={ScanSearch} title="Rien à suivre pour le moment">
              Les diagnostics avec suspicion, résultat indéterminé ou échec technique apparaîtront ici.
            </EmptyState>
          ) : (
            <DiagnosticList items={d.diagnostics_a_suivre_recents} basePath="/agent/diagnostics" showProducer />
          )}
        </>
      )}
    </>
  );
}
