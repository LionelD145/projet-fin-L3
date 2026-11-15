import { AlertTriangle } from 'lucide-react';

// Message d'erreur lisible, avec un bouton "Réessayer" quand c'est utile.
export default function ErrorNotice({ error, onRetry }) {
  if (!error) return null;
  return (
    <div className="notice notice-error" role="alert">
      <AlertTriangle size={22} aria-hidden />
      <div>
        <p>
          <strong>Un problème est survenu</strong>
          {error.message || 'Une erreur est survenue.'}
        </p>
        {onRetry && (
          <button type="button" className="btn btn-secondary btn-small" onClick={onRetry}>
            Réessayer
          </button>
        )}
      </div>
    </div>
  );
}
