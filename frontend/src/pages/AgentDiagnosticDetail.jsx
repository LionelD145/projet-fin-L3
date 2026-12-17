import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ChevronLeft, ImageOff, Phone } from 'lucide-react';
import { api } from '../services/api.js';
import { useAsync } from '../hooks/useAsync.js';
import useDocumentTitle from '../hooks/useDocumentTitle.js';
import Spinner from '../components/Spinner.jsx';
import ErrorNotice from '../components/ErrorNotice.jsx';
import Verdict from '../components/Verdict.jsx';
import SimulationBanner from '../components/SimulationBanner.jsx';
import FicheCard from '../components/FicheCard.jsx';
import { ETAT_LABELS, RESULTAT_LABELS, formatDateTime } from '../utils/format.js';

// Libellés de la partie photographiée (colonne diagnostic.organe).
const ORGANE_LABELS = {
  FEUILLE_JEUNE: 'Jeune feuille',
  FEUILLE_AGEE: 'Feuille âgée',
  RAMEAU: 'Rameau ou tige',
  CABOSSE: 'Cabosse',
  ARBRE: 'Arbre entier',
};

// Détail d'un diagnostic "à suivre", en lecture seule, avec les coordonnées du producteur pour le suivi.
export default function AgentDiagnosticDetail() {
  const { id } = useParams();
  useDocumentTitle(`Diagnostic n° ${id}`);
  const { data, error, loading, reload } = useAsync((signal) => api.agentGetDiagnostic(id, signal), [id]);
  const [imageFailed, setImageFailed] = useState(false);
  const diag = data?.data?.diagnostic;

  return (
    <>
      <div className="page-head">
        <Link to="/agent/diagnostics" className="back">
          <ChevronLeft size={20} aria-hidden /> Diagnostics à suivre
        </Link>
        <div className="page-head-row">
          <div className="page-head-text">
            <p className="eyebrow">Espace agent</p>
            <h1>Diagnostic n° {id}</h1>
          </div>
        </div>
      </div>

      {loading && !diag && <Spinner label="Ouverture du diagnostic…" />}
      <ErrorNotice error={error} onRetry={error?.status === 404 ? undefined : reload} />

      {diag && (
        <>
          {diag.est_simulation && <SimulationBanner />}
          <Verdict diagnostic={diag} />

          <div className="photo-frame">
            {imageFailed ? (
              <div className="empty" style={{ border: 0 }}>
                <ImageOff size={32} aria-hidden />
                <p>Photo indisponible.</p>
              </div>
            ) : (
              <img src={diag.image_url} alt="Photographie envoyée par le producteur" onError={() => setImageFailed(true)} />
            )}
          </div>

          <section className="panel" aria-labelledby="suivi-title">
            <h2 id="suivi-title">Informations de suivi</h2>
            <dl className="facts facts-grid">
              <div>
                <dt>Producteur</dt>
                <dd>{diag.producteur.nom}</dd>
              </div>
              <div>
                <dt>Téléphone</dt>
                <dd>
                  <a href={`tel:${diag.producteur.telephone}`} className="inline-link">
                    <Phone size={15} aria-hidden /> {diag.producteur.telephone}
                  </a>
                </dd>
              </div>
              <div>
                <dt>Date de l’envoi</dt>
                <dd>{formatDateTime(diag.date_heure)}</dd>
              </div>
              <div>
                <dt>État du traitement</dt>
                <dd>{ETAT_LABELS[diag.etat_traitement]}</dd>
              </div>
              <div>
                <dt>Résultat</dt>
                <dd>{diag.resultat ? RESULTAT_LABELS[diag.resultat] : 'Pas de résultat'}</dd>
              </div>
              <div>
                <dt>Version du modèle</dt>
                <dd>{diag.version_modele || 'non communiquée'}</dd>
              </div>
              <div>
                <dt>Partie photographiée</dt>
                <dd>{diag.organe ? ORGANE_LABELS[diag.organe] || diag.organe : 'non précisée'}</dd>
              </div>
              <div>
                <dt>Localité</dt>
                <dd>{diag.localite || 'non précisée'}</dd>
              </div>
              <div>
                <dt>Symptômes déclarés</dt>
                <dd>{diag.symptomes || 'non précisés'}</dd>
              </div>
              {typeof diag.latitude === 'number' && typeof diag.longitude === 'number' && (
                <div>
                  <dt>Position</dt>
                  <dd>
                    {diag.latitude.toFixed(4)}, {diag.longitude.toFixed(4)}
                  </dd>
                </div>
              )}
            </dl>
          </section>

          {diag.recommandations.length > 0 && (
            <section className="reco-section" aria-labelledby="reco-title">
              <div className="section-head">
                <h2 id="reco-title">Fiches affichées au producteur</h2>
                <span className="count-pill">{diag.recommandations.length}</span>
              </div>
              <p className="section-intro">Utile pour accompagner le producteur lors de votre visite.</p>
              <div className="fiche-list">
                {diag.recommandations.map((r, i) => (
                  <FicheCard key={r.id} fiche={r.fiche} commentaire={r.commentaire} motif={r.motif} index={i + 1} />
                ))}
              </div>
            </section>
          )}
        </>
      )}
    </>
  );
}
