import { Component } from 'react';
import { AlertTriangle, RotateCw } from 'lucide-react';

// Filet de sécurité d'affichage : si un écran rencontre une erreur imprévue, on montre un message
// clair avec deux issues plutôt qu'une page blanche. L'erreur est aussi écrite dans la console
// (et donc dans les journaux du navigateur) pour pouvoir être corrigée.
export default class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    // eslint-disable-next-line no-console
    console.error('Erreur d’affichage interceptée', error, info?.componentStack);
  }

  componentDidUpdate(prev) {
    // Changer de page remet le filet à zéro : l'utilisateur n'est pas bloqué.
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <div className="notice notice-error error-panel" role="alert">
        <AlertTriangle size={24} aria-hidden />
        <div>
          <p>
            <strong>Cet écran n’a pas pu s’afficher</strong>
            Une erreur inattendue s’est produite. Vos données ne sont pas perdues : réessayez, ou rechargez la
            page.
          </p>
          <div className="error-panel-actions">
            <button type="button" className="btn btn-small" onClick={() => this.setState({ error: null })}>
              <RotateCw size={17} aria-hidden /> Réessayer
            </button>
            <button type="button" className="btn btn-secondary btn-small" onClick={() => window.location.reload()}>
              Recharger la page
            </button>
          </div>
        </div>
      </div>
    );
  }
}
