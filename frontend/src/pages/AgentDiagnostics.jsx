import { useState } from 'react';
import { ScanSearch } from 'lucide-react';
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
  { key: '', label: 'Tous à suivre' },
  { key: 'suspicion', label: 'Suspicion' },
  { key: 'indetermine', label: 'Indéterminé' },
  { key: 'erreur', label: 'Échec technique' },
];

export default function AgentDiagnostics() {
  useDocumentTitle('Diagnostics à suivre');
  const [type, setType] = useState('');
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useAsync((signal) => api.agentListDiagnostics({ page, limit: 10, type }, signal), [type, page]);
  const items = data?.data || [];

  return (
    <>
      <PageHeader
        eyebrow="Espace agent"
        title="Diagnostics à suivre"
        description="Suspicions de swollen shoot, résultats indéterminés et analyses en échec technique. Consultation seule."
      />

      <div className="filters" role="group" aria-label="Filtrer par type">
        {FILTERS.map((f) => (
          <button
            key={f.key || 'tous'}
            type="button"
            className="chip"
            aria-pressed={type === f.key}
            onClick={() => {
              setType(f.key);
              setPage(1);
            }}
          >
            {f.label}
          </button>
        ))}
      </div>

      {loading && !data && <SkeletonList rows={4} />}
      <ErrorNotice error={error} onRetry={reload} />

      {data && items.length === 0 && (
        <EmptyState icon={ScanSearch} title="Aucun diagnostic à suivre dans cette catégorie">
          Essayez un autre filtre ou revenez plus tard.
        </EmptyState>
      )}

      {items.length > 0 && (
        <>
          <DiagnosticList items={items} basePath="/agent/diagnostics" showProducer />
          <Pagination pagination={data.pagination} onChange={setPage} />
        </>
      )}
    </>
  );
}
