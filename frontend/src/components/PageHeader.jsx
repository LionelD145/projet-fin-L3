import { Link } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';

// En-tête commun aux pages : titre, sous-titre, bouton(s) d'action et retour facultatif.
// Regrouper ce bloc garantit le même rythme visuel sur tous les écrans.
export default function PageHeader({ title, description, actions, backTo, backLabel, eyebrow }) {
  return (
    <header className="page-head">
      {backTo && (
        <Link to={backTo} className="back">
          <ChevronLeft size={20} aria-hidden /> {backLabel || 'Retour'}
        </Link>
      )}
      <div className="page-head-row">
        <div className="page-head-text">
          {eyebrow && <p className="eyebrow">{eyebrow}</p>}
          <h1>{title}</h1>
          {description && <p className="page-sub">{description}</p>}
        </div>
        {actions && <div className="page-actions">{actions}</div>}
      </div>
    </header>
  );
}
