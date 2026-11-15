import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Camera, History as HistoryIcon } from 'lucide-react';
import { api } from '../services/api.js';
import { useAsync } from '../hooks/useAsync.js';
import useDocumentTitle from '../hooks/useDocumentTitle.js';
import PageHeader from '../components/PageHeader.jsx';
import ErrorNotice from '../components/ErrorNotice.jsx';
import EmptyState from '../components/EmptyState.jsx';
import Pagination from '../components/Pagination.jsx';
import DiagnosticList from '../components/DiagnosticList.jsx';
import { SkeletonList } from '../components/Skeleton.jsx';

const FILTERS = [
  { key: 'tous', label: 'Tous', params: {} },
  { key: 'suspicion', label: 'Suspicion', params: { resultat: 'suspicion_swollen_shoot' } },
  { key: 'sain', label: 'Aucun signe repéré', params: { resultat: 'sain_selon_modele' } },
  { key: 'indetermine', label: 'Indéterminé', params: { resultat: 'indetermine' } },
  { key: 'erreur', label: 'Échec technique', params: { etat: 'error' } },
];

export default function History() {
  useDocumentTitle('Historique');
  const [filter, setFilter] = useState('tous');
  const [page, setPage] = useState(1);
  const params = { page, limit: 10, ...FILTERS.find((f) => f.key === filter).params };
  const { data, error, loading, reload } = useAsync((signal) => api.listDiagnostics(params, signal), [filter, page]);

  const items = data?.data || [];
  const total = data?.pagination?.total ?? 0;

  return (
    <>
      <PageHeader
        title="Historique des diagnostics"
        description="Tous vos diagnostics, du plus récent au plus ancien."
        actions={
          <Link to="/diagnostics/nouveau" className="btn btn-pod">
            <Camera size={20} aria-hidden /> Nouveau diagnostic
          </Link>
        }
      />

      <div className="filters" role="group" aria-label="Filtrer par résultat">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            type="button"
            className="chip"
            aria-pressed={filter === f.key}
            onClick={() => {
              setFilter(f.key);
              setPage(1);
            }}
          >
            {f.label}
          </button>
        ))}
      </div>

      {loading && !data && <SkeletonList rows={4} />}
      <ErrorNotice error={error} onRetry={reload} />

      {data && items.length > 0 && (
        <p className="result-count" role="status">
          {total} diagnostic{total > 1 ? 's' : ''}
          {filter !== 'tous' ? ' dans cette catégorie' : ''}
        </p>
      )}

      {data && items.length === 0 && (
        <EmptyState
          icon={HistoryIcon}
          title={filter === 'tous' ? 'Aucun diagnostic pour le moment' : 'Aucun diagnostic dans cette catégorie'}
          action={
            filter === 'tous' ? (
              <Link to="/diagnostics/nouveau" className="btn">
                <Camera size={20} aria-hidden /> Nouveau diagnostic
              </Link>
            ) : (
              <button type="button" className="btn btn-secondary" onClick={() => setFilter('tous')}>
                Voir tous les diagnostics
              </button>
            )
          }
        >
          {filter === 'tous'
            ? 'Vos diagnostics apparaîtront ici dès que vous aurez envoyé une première photo.'
            : 'Essayez un autre filtre.'}
        </EmptyState>
      )}

      {items.length > 0 && (
        <>
          <DiagnosticList items={items} />
          <Pagination pagination={data.pagination} onChange={setPage} />
        </>
      )}
    </>
  );
}
