import { Link } from 'react-router-dom';
import { Leaf } from 'lucide-react';
import { DiagnosticBadge, SimulationBadge } from './StatusBadges.jsx';
import { formatDateTime, diagnosticTone } from '../utils/format.js';

// Liste de diagnostics (producteur ou agent). `basePath` : début de l'adresse du détail.
export default function DiagnosticList({ items, basePath = '/diagnostics', showProducer = false }) {
  return (
    <ul className="dlist">
      {items.map((d) => (
        <li key={d.id}>
          <Link to={`${basePath}/${d.id}`} className={`drow tone-${diagnosticTone(d)}`}>
            {d.image_url ? (
              <img className="thumb" src={d.image_url} alt="" loading="lazy" onError={(e) => (e.currentTarget.style.visibility = 'hidden')} />
            ) : (
              <span className="thumb thumb-empty">
                <Leaf aria-hidden />
              </span>
            )}
            <div className="drow-body">
              <div className="drow-title">
                <DiagnosticBadge diagnostic={d} />
                {d.est_simulation && <SimulationBadge />}
              </div>
              <div className="meta">
                Diagnostic n° {d.id} · {formatDateTime(d.date_heure)}
                {showProducer && d.producteur?.nom ? ` · ${d.producteur.nom}` : ''}
              </div>
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}
