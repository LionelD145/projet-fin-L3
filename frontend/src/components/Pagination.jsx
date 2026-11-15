import { ChevronLeft, ChevronRight } from 'lucide-react';

export default function Pagination({ pagination, onChange }) {
  if (!pagination || pagination.totalPages <= 1) return null;
  const { page, totalPages, total } = pagination;
  return (
    <nav className="pager" aria-label="Pagination">
      <button type="button" className="btn btn-secondary btn-small" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        <ChevronLeft size={18} aria-hidden /> Précédent
      </button>
      <span>
        Page {page} sur {totalPages} ({total} résultats)
      </span>
      <button
        type="button"
        className="btn btn-secondary btn-small"
        disabled={page >= totalPages}
        onClick={() => onChange(page + 1)}
      >
        Suivant <ChevronRight size={18} aria-hidden />
      </button>
    </nav>
  );
}
