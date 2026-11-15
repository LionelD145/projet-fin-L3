import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Camera, ChevronLeft, ChevronRight, ImageOff, Info, ListChecks, ArrowRight } from 'lucide-react';
import { api } from '../services/api.js';
import useDocumentTitle from '../hooks/useDocumentTitle.js';
import Spinner from '../components/Spinner.jsx';
import ErrorNotice from '../components/ErrorNotice.jsx';
import Verdict from '../components/Verdict.jsx';
import SimulationBanner from '../components/SimulationBanner.jsx';
import FicheCard from '../components/FicheCard.jsx';
import { ETAT_LABELS, RESULTAT_LABELS, formatDateTime, isRunning, diagnosticTone } from '../utils/format.js';

const POLL_MS = 1500;
const SLOW_POLL_MS = 5000;
const FAST_POLLS = 40; // ~1 minute à 1,5 s, puis on relève toutes les 5 s sans jamais abandonner

// « Et maintenant ? » : trois étapes concrètes, adaptées au type de résultat.
// Ce sont des consignes de démarche dans l'application, pas des prescriptions agronomiques.
const ETAPES = {
  alert: [
    'Faites examiner le plant par un agent de la coopérative ou un technicien : une photo ne confirme pas une maladie.',
    'Refaites une photo du même plant dans quelques jours, en plein jour, pour suivre son évolution.',
    'Lisez les conseils ci-dessus : ils proviennent de fiches validées par la coopérative.',
  ],
  ok: [
    'Continuez à surveiller régulièrement vos plants.',
    'Refaites une photo si vous remarquez un changement sur une feuille, un rameau ou une cabosse.',
    'Au moindre doute, demandez l’avis d’un agent ou d’un technicien.',
  ],
  unknown: [
    'Reprenez une photo nette, en plein jour, avec la partie concernée bien visible.',
    'Cadrez une seule partie de la plante : feuille, rameau ou cabosse.',
    'Si le résultat reste indéterminé, demandez l’avis d’un agent ou d’un technicien.',
  ],
  error: [
    'Réessayez avec la même photo : l’échec est technique, il ne dit rien de l’état de votre plant.',
    'Vérifiez votre connexion internet si le problème se répète.',
    'Si l’échec persiste, contactez un agent de la coopérative.',
  ],
};

// Utilisée pour deux adresses : "résultat" (juste après l'envoi) et "détail" (depuis l'historique).
// Tant que l'analyse n'est pas terminée, la page interroge le serveur : toutes les 1,5 s au début,
// puis toutes les 5 s, sans jamais s'arrêter. L'affichage se met à jour tout seul.
export default function DiagnosticView({ fresh = false }) {
  const { id } = useParams();
  useDocumentTitle(fresh ? 'Résultat de l’analyse' : `Diagnostic n° ${id}`);
  const [state, setState] = useState({ diag: null, error: null, loading: true });
  const [timedOut, setTimedOut] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [imageFailed, setImageFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    let timer = null;
    let polls = 0;
    let running = true;
    const controller = new AbortController();

    setState({ diag: null, error: null, loading: true });
    setTimedOut(false);
    setImageFailed(false);

    function schedule(ms) {
      clearTimeout(timer);
      if (alive && running) timer = setTimeout(load, ms);
    }

    async function load() {
      clearTimeout(timer); // évite deux requêtes simultanées (retour d'onglet + minuterie)
      try {
        const r = await api.getDiagnostic(id, controller.signal);
        if (!alive) return;
        const diag = r.data.diagnostic;
        setState({ diag, error: null, loading: false });
        if (!isRunning(diag)) {
          running = false;
          clearTimeout(timer);
          return;
        }
        polls += 1;
        if (polls === FAST_POLLS) setTimedOut(true);
        // On ne s'arrête jamais tant que l'analyse n'est pas terminée : un modèle lent peut
        // dépasser plusieurs minutes, et le résultat doit apparaître sans rechargement.
        schedule(polls < FAST_POLLS ? POLL_MS : SLOW_POLL_MS);
      } catch (error) {
        if (!alive || error.name === 'AbortError') return;
        setState((s) => ({ ...s, error, loading: false }));
        // Une coupure réseau passagère ne doit pas arrêter définitivement le suivi.
        schedule(SLOW_POLL_MS);
      }
    }

    // Au retour sur l'onglet (ou après un verrouillage de téléphone), on vérifie tout de suite.
    const onVisible = () => {
      if (document.visibilityState === 'visible' && running && alive) load();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);

    load();
    return () => {
      alive = false;
      running = false;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
      controller.abort();
    };
  }, [id, attempt]);

  const { diag, error, loading } = state;
  const retry = () => setAttempt((a) => a + 1);
  const tone = diag ? diagnosticTone(diag) : null;
  const reco = diag?.recommandations || [];
  // « pending » n'a pas d'étapes : le bandeau de verdict explique déjà l'attente.
  const etapes = (tone && ETAPES[tone]) || [];

  return (
    <>
      <div className="page-head">
        <Link to={fresh ? '/diagnostics/nouveau' : '/historique'} className="back">
          <ChevronLeft size={20} aria-hidden /> {fresh ? 'Nouveau diagnostic' : 'Historique'}
        </Link>
        <div className="page-head-row">
          <div className="page-head-text">
            <p className="eyebrow">Diagnostic n° {id}</p>
            <h1>{fresh ? 'Résultat de l’analyse' : 'Détail du diagnostic'}</h1>
          </div>
          {fresh && (
            <div className="page-actions">
              <Link to="/diagnostics/nouveau" className="btn btn-secondary btn-small">
                <Camera size={18} aria-hidden /> Analyser une autre photo
              </Link>
            </div>
          )}
        </div>
      </div>

      {loading && !diag && <Spinner label="Ouverture du diagnostic…" />}
      <ErrorNotice error={error} onRetry={retry} />

      {diag && (
        <>
          {diag.est_simulation && <SimulationBanner />}
          <Verdict diagnostic={diag} />

          {timedOut && (
            <div className="notice notice-warn" role="status">
              <Info size={22} aria-hidden />
              <div>
                <p>
                  <strong>L’analyse est plus longue que prévu</strong>
                  Le résultat s’affichera automatiquement dès qu’il sera prêt, sans recharger la page. Vous
                  pouvez aussi quitter cet écran : il restera disponible dans votre historique.
                </p>
                <button type="button" className="btn btn-secondary btn-small" onClick={retry}>
                  Vérifier maintenant
                </button>
              </div>
            </div>
          )}

          <div className="photo-frame">
            {imageFailed ? (
              <div className="empty" style={{ border: 0 }}>
                <ImageOff size={32} aria-hidden />
                <p>Photo indisponible.</p>
              </div>
            ) : (
              <img src={diag.image_url} alt="Photographie envoyée pour ce diagnostic" onError={() => setImageFailed(true)} />
            )}
          </div>

          {diag.etat_traitement === 'completed' && diag.resultat === 'suspicion_swollen_shoot' && (
            <section className="reco-section" aria-labelledby="reco-title">
              <div className="section-head">
                <h2 id="reco-title">Recommandations</h2>
                {reco.length > 0 && (
                  <span className="count-pill">
                    {reco.length} conseil{reco.length > 1 ? 's' : ''}
                  </span>
                )}
              </div>
              {reco.length > 0 ? (
                <>
                  <p className="section-intro">
                    Classées de la plus utile à la plus générale. Chaque fiche indique sa source et sa date de
                    validation.
                  </p>
                  <div className="fiche-list">
                    {reco.map((r, i) => (
                      <FicheCard key={r.id} fiche={r.fiche} commentaire={r.commentaire} motif={r.motif} index={i + 1} />
                    ))}
                  </div>
                </>
              ) : (
                <div className="notice notice-info" role="note">
                  <Info size={22} aria-hidden />
                  <p>
                    <strong>Aucune recommandation validée n’est actuellement disponible.</strong>
                    En attendant, faites vérifier votre plant par un agent ou un technicien agricole compétent.
                  </p>
                </div>
              )}
            </section>
          )}

          {etapes.length > 0 && (
            <section className="panel steps-panel" aria-labelledby="etapes-title">
              <div className="panel-head">
                <h2 id="etapes-title">
                  <ListChecks size={22} aria-hidden /> Et maintenant ?
                </h2>
              </div>
              <ol className="steps">
                {etapes.map((txt, i) => (
                  <li key={i}>
                    <span className="step-num" aria-hidden="true">
                      {i + 1}
                    </span>
                    <span>{txt}</span>
                  </li>
                ))}
              </ol>
              {tone === 'alert' && (
                <Link to="/fiches" className="inline-link">
                  Voir toutes les recommandations <ChevronRight size={16} aria-hidden />
                </Link>
              )}
            </section>
          )}

          <section className="panel" aria-labelledby="infos-title">
            <h2 id="infos-title">Informations</h2>
            <dl className="facts facts-grid">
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
                <dd>{diag.resultat ? RESULTAT_LABELS[diag.resultat] : 'Pas encore de résultat'}</dd>
              </div>
              {diag.maladie && (
                <div>
                  <dt>Maladie concernée</dt>
                  <dd>{diag.maladie}</dd>
                </div>
              )}
              <div>
                <dt>Version du modèle</dt>
                <dd>{diag.version_modele || 'non communiquée'}</dd>
              </div>
            </dl>
          </section>

          {fresh && (
            <div className="link-row">
              <Link to="/diagnostics/nouveau" className="btn">
                <Camera size={20} aria-hidden /> Analyser une autre photo
              </Link>
              <Link to="/historique" className="btn btn-secondary">
                Voir l’historique <ArrowRight size={18} aria-hidden />
              </Link>
            </div>
          )}
        </>
      )}
    </>
  );
}
