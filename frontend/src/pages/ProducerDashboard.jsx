import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Camera, Leaf, Loader2, AlertTriangle, BookOpenCheck, ChevronRight, ClipboardList } from 'lucide-react';
import { api } from '../services/api.js';
import { useAsync } from '../hooks/useAsync.js';
import { useAuth } from '../hooks/AuthContext.jsx';
import useDocumentTitle from '../hooks/useDocumentTitle.js';
import PageHeader from '../components/PageHeader.jsx';
import ErrorNotice from '../components/ErrorNotice.jsx';
import EmptyState from '../components/EmptyState.jsx';
import DiagnosticList from '../components/DiagnosticList.jsx';
import FicheCard from '../components/FicheCard.jsx';
import { SkeletonCards } from '../components/Skeleton.jsx';
import { DiagnosticBadge } from '../components/StatusBadges.jsx';
import { formatDateTime, diagnosticTone } from '../utils/format.js';

export default function ProducerDashboard() {
  useDocumentTitle('Accueil');
  const { user } = useAuth();
  const { data, error, loading, reload } = useAsync((signal) => api.producerDashboard(signal), []);
  const d = data?.data;

  // Si des analyses sont en cours, on actualise automatiquement le tableau de bord.
  useEffect(() => {
    if (!d?.en_cours) return undefined;
    const t = setTimeout(reload, 4000);
    return () => clearTimeout(t);
  }, [d, reload]);

  const conseils = d?.conseils;
  const fiches = conseils?.fiches || [];
  const dernier = d?.dernier_resultat;

  return (
    <>
      <PageHeader
        eyebrow="Tableau de bord"
        title={`Bonjour, ${user.nom}`}
        description="Un aperçu de vos analyses et des conseils qui vous sont destinés."
        actions={
          <Link to="/diagnostics/nouveau" className="btn btn-pod">
            <Camera size={21} aria-hidden /> Nouveau diagnostic
          </Link>
        }
      />

      {loading && !d && <SkeletonCards count={2} />}
      <ErrorNotice error={error} onRetry={reload} />

      {d && (
        <>
          <div className="figures">
            <div className="figure">
              <span className="figure-icon tone-neutral" aria-hidden="true">
                <Leaf size={20} />
              </span>
              <strong>{d.total_diagnostics}</strong>
              <span>diagnostics enregistrés</span>
            </div>
            <div className="figure">
              <span className="figure-icon tone-pending" aria-hidden="true">
                <Loader2 size={20} className={d.en_cours ? 'spin' : ''} />
              </span>
              <strong>{d.en_cours}</strong>
              <span>en cours d’analyse</span>
            </div>
            <div className={`figure ${d.par_resultat.suspicion_swollen_shoot ? 'is-alert' : ''}`}>
              <span className="figure-icon tone-alert" aria-hidden="true">
                <AlertTriangle size={20} />
              </span>
              <strong>{d.par_resultat.suspicion_swollen_shoot}</strong>
              <span>nécessitent une vérification</span>
            </div>
            <div className="figure">
              <span className="figure-icon tone-ok" aria-hidden="true">
                <BookOpenCheck size={20} />
              </span>
              <strong>{d.fiches_validees_disponibles}</strong>
              <span>conseils disponibles</span>
            </div>
          </div>

          <section className="panel" aria-labelledby="dernier-titre">
            <div className="section-head">
              <h2 id="dernier-titre">Dernier résultat</h2>
              {dernier && <Link to="/historique">Historique</Link>}
            </div>

            {dernier ? (
              <div className={`last-result tone-${diagnosticTone(dernier)}`}>
                <img
                  className="last-result-thumb"
                  src={dernier.image_url}
                  alt=""
                  loading="lazy"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                  }}
                />
                <div className="last-result-body">
                  <DiagnosticBadge diagnostic={dernier} />
                  <p className="last-result-date">Analyse du {formatDateTime(dernier.date_heure)}</p>
                  <Link to={`/diagnostics/${dernier.id}`} className="btn btn-secondary btn-small">
                    Voir le détail <ChevronRight size={17} aria-hidden />
                  </Link>
                </div>
              </div>
            ) : (
              <div className="mini-empty">
                <ClipboardList size={26} aria-hidden />
                <p>Aucun diagnostic terminé pour le moment. Envoyez une première photo pour commencer.</p>
                <Link to="/diagnostics/nouveau" className="btn btn-secondary btn-small">
                  Photographier un plant
                </Link>
              </div>
            )}
          </section>

          <section className="panel" aria-labelledby="conseils-titre">
            <div className="section-head">
              <h2 id="conseils-titre">Vos conseils</h2>
              <Link to="/fiches">Tout voir</Link>
            </div>

            {fiches.length === 0 ? (
              <div className="mini-empty">
                <BookOpenCheck size={26} aria-hidden />
                <p>Aucun conseil validé n’est publié pour le moment.</p>
              </div>
            ) : (
              <>
                <p className="panel-sub">
                  {conseils.motif === 'suspicion'
                    ? 'Fiches proposées pour votre dernier diagnostic avec suspicion de swollen shoot, de la plus utile à la plus générale.'
                    : 'Conseils généraux de prévention et de surveillance.'}
                </p>
                <div className="fiche-grid mini-fiches">
                  {fiches.slice(0, 2).map((f) => (
                    <FicheCard key={f.id} fiche={f} compact />
                  ))}
                </div>
                <div className="conseils-links">
                  {conseils.diagnostic_id && (
                    <Link to={`/diagnostics/${conseils.diagnostic_id}`} className="inline-link">
                      Conseils de ce diagnostic <ChevronRight size={16} aria-hidden />
                    </Link>
                  )}
                  {fiches.length > 2 && (
                    <Link to="/fiches" className="inline-link">
                      Tous les conseils ({fiches.length}) <ChevronRight size={16} aria-hidden />
                    </Link>
                  )}
                </div>
              </>
            )}
          </section>

          <section aria-labelledby="recents-titre">
            <div className="section-head">
              <h2 id="recents-titre">Diagnostics récents</h2>
              {d.total_diagnostics > 0 && <Link to="/historique">Tout l’historique</Link>}
            </div>
            {d.diagnostics_recents.length === 0 ? (
              <EmptyState
                icon={Leaf}
                title="Vous n’avez pas encore de diagnostic"
                action={
                  <Link to="/diagnostics/nouveau" className="btn">
                    <Camera size={20} aria-hidden /> Photographier un plant
                  </Link>
                }
              >
                Prenez en photo une feuille, un rameau ou une cabosse de votre cacaoyer pour obtenir une première
                indication.
              </EmptyState>
            ) : (
              <DiagnosticList items={d.diagnostics_recents} />
            )}
          </section>
        </>
      )}
    </>
  );
}
