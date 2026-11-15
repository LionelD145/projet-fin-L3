import { useState } from 'react';
import { Clock3, UserCheck, UserMinus, UserX, Users } from 'lucide-react';
import { api } from '../services/api.js';
import { useAsync } from '../hooks/useAsync.js';
import { useToast } from '../hooks/ToastContext.jsx';
import useDocumentTitle from '../hooks/useDocumentTitle.js';
import PageHeader from '../components/PageHeader.jsx';
import ErrorNotice from '../components/ErrorNotice.jsx';
import EmptyState from '../components/EmptyState.jsx';
import Pagination from '../components/Pagination.jsx';
import { SkeletonList } from '../components/Skeleton.jsx';
import { AGENT_ETAT_LABELS, AGENT_ETAT_TONE, formatDateTime } from '../utils/format.js';

const FILTERS = [
  { key: '', label: 'Tous' },
  { key: 'en_attente', label: 'En attente' },
  { key: 'actif', label: 'Actifs' },
  { key: 'desactive', label: 'Désactivés' },
  { key: 'refusee', label: 'Refusés' },
];

// Actions proposées selon l'état du compte. Le serveur revérifie chaque transition.
const ACTIONS = {
  en_attente: [
    { action: 'valider', label: 'Valider', primary: true },
    { action: 'refuser', label: 'Refuser', confirm: (a) => `Refuser la demande de ${a.nom} ?` },
  ],
  refusee: [{ action: 'valider', label: 'Valider finalement' }],
  actif: [{ action: 'desactiver', label: 'Désactiver', confirm: (a) => `Désactiver le compte de ${a.nom} ? Son accès sera coupé immédiatement.` }],
  desactive: [{ action: 'reactiver', label: 'Réactiver' }],
};

const DONE = {
  valider: 'Le compte est validé : l’agent peut se connecter.',
  refuser: 'La demande est refusée.',
  desactiver: 'Le compte est désactivé.',
  reactiver: 'Le compte est réactivé.',
};

export default function AdminAgents() {
  useDocumentTitle('Comptes agents');
  const toast = useToast();
  const [statut, setStatut] = useState('');
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState(null);

  const summary = useAsync((signal) => api.adminSummary(signal), []);
  const list = useAsync((signal) => api.adminListAgents({ page, limit: 10, statut }, signal), [statut, page]);
  const s = summary.data?.data;
  const items = list.data?.data || [];

  async function decide(agent, a) {
    if (a.confirm && !window.confirm(a.confirm(agent))) return;
    setBusyId(agent.id);
    try {
      await api.adminDecideAgent(agent.id, a.action);
      toast.success(DONE[a.action]);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setBusyId(null);
      list.reload();
      summary.reload();
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Espace administrateur"
        title="Comptes agents"
        description="Validez les demandes d’inscription des agents et suivez leurs comptes. Vous n’avez pas accès aux diagnostics ni aux photos des producteurs."
      />

      <ErrorNotice error={summary.error} onRetry={summary.reload} />
      {s && (
        <div className="figures">
          <div className={`figure ${s.agents_en_attente > 0 ? 'is-alert' : ''}`}>
            <span className="figure-icon tone-pending" aria-hidden="true">
              <Clock3 size={20} />
            </span>
            <strong>{s.agents_en_attente}</strong>
            <span>Demandes en attente</span>
          </div>
          <div className="figure">
            <span className="figure-icon tone-ok" aria-hidden="true">
              <UserCheck size={20} />
            </span>
            <strong>{s.agents_actifs}</strong>
            <span>Agents actifs</span>
          </div>
          <div className="figure">
            <span className="figure-icon tone-neutral" aria-hidden="true">
              <UserX size={20} />
            </span>
            <strong>{s.agents_desactives}</strong>
            <span>Agents désactivés</span>
          </div>
          <div className="figure">
            <span className="figure-icon tone-alert" aria-hidden="true">
              <UserMinus size={20} />
            </span>
            <strong>{s.agents_refuses}</strong>
            <span>Demandes refusées</span>
          </div>
        </div>
      )}

      <div className="filters" role="group" aria-label="Filtrer les agents">
        {FILTERS.map((f) => (
          <button
            key={f.key || 'tous'}
            type="button"
            className="chip"
            aria-pressed={statut === f.key}
            onClick={() => {
              setStatut(f.key);
              setPage(1);
            }}
          >
            {f.label}
          </button>
        ))}
      </div>

      {list.loading && !list.data && <SkeletonList rows={3} />}
      <ErrorNotice error={list.error} onRetry={list.reload} />

      {list.data && items.length === 0 && (
        <EmptyState icon={Users} title="Aucun agent dans cette catégorie">
          Les demandes apparaîtront ici dès qu’un agent s’inscrira depuis la page « Demander un compte agent ».
        </EmptyState>
      )}

      {items.length > 0 && (
        <>
          <ul className="dlist">
            {items.map((a) => (
              <li key={a.id}>
                <div className={`arow etat-${a.etat}`}>
                  <div className="arow-main">
                    <p className="arow-name">
                      {a.nom} <span className={`badge badge-${AGENT_ETAT_TONE[a.etat]}`}>{AGENT_ETAT_LABELS[a.etat]}</span>
                    </p>
                    <p className="arow-meta">
                      {a.telephone}
                      {a.email ? ` · ${a.email}` : ''}
                    </p>
                    <p className="arow-meta">
                      Inscrit le {formatDateTime(a.date_creation)}
                      {a.date_decision ? ` · dernière décision le ${formatDateTime(a.date_decision)}${a.decide_par ? ` par ${a.decide_par}` : ''}` : ''}
                    </p>
                  </div>
                  <div className="arow-actions">
                    {(ACTIONS[a.etat] || []).map((act) => (
                      <button
                        key={act.action}
                        type="button"
                        className={act.primary ? 'btn btn-small' : 'btn btn-secondary btn-small'}
                        disabled={busyId === a.id}
                        onClick={() => decide(a, act)}
                      >
                        {act.primary && <UserCheck size={18} aria-hidden />}
                        {act.label}
                        <span className="sr-only"> {a.nom}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </li>
            ))}
          </ul>
          <Pagination pagination={list.data.pagination} onChange={setPage} />
        </>
      )}
    </>
  );
}
