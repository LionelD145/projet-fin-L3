import { CategorieBadge, PriorityBadge, FicheStatusBadge } from './StatusBadges.jsx';
import { formatDate } from '../utils/format.js';

// Fiche de recommandation : catégorie, priorité, description, précautions, source et date.
// Le même composant sert au producteur (fiches validées), à l'agent et à l'administrateur
// (où `actions` ajoute les boutons de gestion).
export default function FicheCard({ fiche, commentaire, motif, index, compact = false, actions }) {
  const statutClass =
    fiche.statut_validation === 'brouillon' ? 'is-draft' : fiche.statut_validation === 'retiree' ? 'is-withdrawn' : '';

  return (
    <article className={`fiche fiche-${fiche.categorie} ${statutClass} ${compact ? 'fiche-compact' : ''}`}>
      <div className="fiche-top">
        <CategorieBadge categorie={fiche.categorie} />
        <PriorityBadge priorite={fiche.priorite} />
        {fiche.statut_validation !== 'validee' && <FicheStatusBadge statut={fiche.statut_validation} />}
        {index && <span className="fiche-index">Conseil {index}</span>}
      </div>

      <h3 className="fiche-title">{fiche.titre}</h3>
      {motif && <p className="fiche-motif">{motif}</p>}
      <p className="fiche-desc">{fiche.description}</p>
      {commentaire && <p className="comment">{commentaire}</p>}

      {fiche.precautions && (
        <div className="precautions">
          <p className="sub">Précautions</p>
          <p>{fiche.precautions}</p>
        </div>
      )}

      <footer className="fiche-foot">
        <span>
          <strong>Source</strong> {fiche.source_reference || 'non renseignée'}
        </span>
        <span>
          <strong>Validation</strong> {fiche.date_validation ? formatDate(fiche.date_validation) : 'non validée'}
        </span>
        {fiche.maladie && (
          <span>
            <strong>Maladie</strong> {fiche.maladie}
          </span>
        )}
      </footer>

      {actions && <div className="fiche-actions">{actions}</div>}
    </article>
  );
}
