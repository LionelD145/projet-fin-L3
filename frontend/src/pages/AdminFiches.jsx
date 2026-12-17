import { useEffect, useMemo, useState } from 'react';
import {
  ClipboardList,
  Plus,
  Search,
  PencilLine,
  ShieldCheck,
  FileEdit,
  Archive,
  Info,
  Loader2,
} from 'lucide-react';
import { api } from '../services/api.js';
import { useAsync } from '../hooks/useAsync.js';
import { useToast } from '../hooks/ToastContext.jsx';
import useDocumentTitle from '../hooks/useDocumentTitle.js';
import PageHeader from '../components/PageHeader.jsx';
import FicheForm from '../components/FicheForm.jsx';
import Pagination from '../components/Pagination.jsx';
import ErrorNotice from '../components/ErrorNotice.jsx';
import EmptyState from '../components/EmptyState.jsx';
import { SkeletonCards } from '../components/Skeleton.jsx';
import { CategorieBadge, PriorityBadge, FicheStatusBadge } from '../components/StatusBadges.jsx';
import { FICHE_ACTIONS, formatDate, formatDateTime } from '../utils/format.js';

const FILTRES = [
  { key: '', label: 'Toutes' },
  { key: 'brouillon', label: 'Brouillons' },
  { key: 'validee', label: 'Validées' },
  { key: 'retiree', label: 'Retirées' },
];

// Gestion du référentiel de recommandations : l'administrateur rédige les fiches, les rattache à
// une maladie, puis les valide (source + date) ou les retire. C'est ce contenu — et lui seul —
// que reçoivent les producteurs dans leurs résultats de diagnostic.
export default function AdminFiches() {
  useDocumentTitle('Fiches de recommandation');
  const toast = useToast();

  const [statut, setStatut] = useState('');
  const [saisie, setSaisie] = useState('');
  const [recherche, setRecherche] = useState('');
  const [page, setPage] = useState(1);
  const [edition, setEdition] = useState(null); // null | 'nouvelle' | fiche
  const [busyId, setBusyId] = useState(null);

  const summary = useAsync((signal) => api.adminFichesSummary(signal), []);
  const maladies = useAsync((signal) => api.adminMaladies(signal), []);
  const liste = useAsync(
    (signal) => api.adminListFiches({ page, limit: 10, statut, q: recherche }, signal),
    [statut, recherche, page]
  );

  // Recherche différée : on n'interroge pas le serveur à chaque frappe.
  useEffect(() => {
    const t = setTimeout(() => {
      setRecherche(saisie.trim());
      setPage(1);
    }, 320);
    return () => clearTimeout(t);
  }, [saisie]);

  const s = summary.data?.data;
  const fiches = liste.data?.data || [];
  const enEdition = edition === 'nouvelle' ? null : edition;
  const formulaireOuvert = edition !== null;
  const nbValidees = s?.fiches_validees ?? 0;

  const actionsParStatut = useMemo(() => FICHE_ACTIONS, []);

  function onSaved(fiche, { creation }) {
    setEdition(null);
    toast.success(creation ? 'La fiche est créée.' : 'La fiche est enregistrée.');
    liste.reload();
    summary.reload();
  }

  async function decider(fiche, act) {
    if (act.confirm && !window.confirm(act.confirm(fiche))) return;
    if (fiche.statut_validation === 'brouillon' && act.action === 'valider' && (!fiche.source_reference || !fiche.date_validation)) {
      toast.error('Renseignez d’abord la source et la date de validation pour pouvoir publier cette fiche.');
      setEdition(fiche);
      return;
    }
    setBusyId(fiche.id);
    try {
      await api.adminDecideFiche(fiche.id, act.action);
      toast.success(act.done);
      liste.reload();
      summary.reload();
    } catch (err) {
      toast.error(err.message);
      if (err.code === 'FICHE_INCOMPLETE') setEdition(fiche);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <PageHeader
        eyebrow="Référentiel des conseils"
        title="Fiches de recommandation"
        description="Seules les fiches validées sont proposées aux producteurs. Une fiche doit citer une source et une date de validation pour être publiée."
        actions={
          !formulaireOuvert && (
            <button type="button" className="btn btn-pod" onClick={() => setEdition('nouvelle')}>
              <Plus size={20} aria-hidden /> Nouvelle fiche
            </button>
          )
        }
      />

      {nbValidees === 0 && !summary.loading && (
        <div className="notice notice-warn" role="status">
          <Info size={22} aria-hidden />
          <p>
            <strong>Aucune fiche validée pour le moment</strong>
            Les producteurs ne reçoivent donc aucun conseil à la fin d’une analyse. Créez une fiche, puis
            validez-la.
          </p>
        </div>
      )}

      <ErrorNotice error={summary.error} onRetry={summary.reload} />
      {s && (
        <div className="figures">
          <div className="figure">
            <span className="figure-icon tone-ok" aria-hidden="true">
              <ShieldCheck size={20} />
            </span>
            <strong>{s.fiches_validees}</strong>
            <span>fiches publiées</span>
          </div>
          <div className={`figure ${s.fiches_brouillon > 0 ? 'is-alert' : ''}`}>
            <span className="figure-icon tone-pending" aria-hidden="true">
              <FileEdit size={20} />
            </span>
            <strong>{s.fiches_brouillon}</strong>
            <span>brouillon(s) à relire</span>
          </div>
          <div className="figure">
            <span className="figure-icon tone-neutral" aria-hidden="true">
              <Archive size={20} />
            </span>
            <strong>{s.fiches_retirees}</strong>
            <span>fiche(s) retirée(s)</span>
          </div>
          <div className="figure">
            <span className="figure-icon tone-info" aria-hidden="true">
              <Info size={20} />
            </span>
            <strong>{s.fiches_generales}</strong>
            <span>conseil(s) général(s)</span>
          </div>
        </div>
      )}

      {formulaireOuvert && (
        <FicheForm
          key={enEdition?.id || 'nouvelle'}
          fiche={enEdition}
          maladies={maladies.data?.data || []}
          onSaved={onSaved}
          onCancel={() => setEdition(null)}
        />
      )}

      <div className="toolbar">
        <div className="search">
          <Search size={19} aria-hidden />
          <label htmlFor="recherche-fiche" className="sr-only">
            Rechercher une fiche
          </label>
          <input
            id="recherche-fiche"
            type="search"
            className="input search-input"
            placeholder="Rechercher un titre, un contenu, une source…"
            value={saisie}
            onChange={(e) => setSaisie(e.target.value)}
          />
        </div>
        <div className="filters" role="group" aria-label="Filtrer par statut">
          {FILTRES.map((f) => (
            <button
              key={f.key || 'toutes'}
              type="button"
              className="chip"
              aria-pressed={statut === f.key}
              onClick={() => {
                setStatut(f.key);
                setPage(1);
              }}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {liste.loading && !liste.data && <SkeletonCards count={2} />}
      <ErrorNotice error={liste.error} onRetry={liste.reload} />

      {liste.data && fiches.length === 0 && (
        <EmptyState
          icon={ClipboardList}
          title={recherche || statut ? 'Aucune fiche ne correspond à cette recherche' : 'Le référentiel est vide'}
          action={
            recherche || statut ? (
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setSaisie('');
                  setRecherche('');
                  setStatut('');
                }}
              >
                Réinitialiser les filtres
              </button>
            ) : (
              <button type="button" className="btn" onClick={() => setEdition('nouvelle')}>
                <Plus size={20} aria-hidden /> Créer la première fiche
              </button>
            )
          }
        >
          {recherche || statut
            ? 'Essayez d’autres mots-clés ou un autre statut.'
            : 'Rédigez un premier conseil, rattachez-le à une maladie (ou laissez-le général), puis validez-le avec sa source.'}
        </EmptyState>
      )}

      {fiches.length > 0 && (
        <>
          <ul className="fiche-list">
            {fiches.map((f) => {
              const actions = actionsParStatut[f.statut_validation] || [];
              return (
                <li key={f.id}>
                  <article className={`fiche-admin etat-${f.statut_validation}`}>
                    <div className="fiche-admin-top">
                      <CategorieBadge categorie={f.categorie} />
                      <PriorityBadge priorite={f.priorite} />
                      <FicheStatusBadge statut={f.statut_validation} />
                      <span className="fiche-id">Fiche n° {f.id}</span>
                    </div>
                    <h3>{f.titre}</h3>
                    <p className="fiche-desc">{f.description}</p>
                    {f.precautions && (
                      <p className="fiche-prec">
                        <strong>Précautions :</strong> {f.precautions}
                      </p>
                    )}

                    <dl className="fiche-admin-meta">
                      <div>
                        <dt>Maladie</dt>
                        <dd>{f.maladie || 'Conseil général'}</dd>
                      </div>
                      <div>
                        <dt>Source</dt>
                        <dd>{f.source_reference || <span className="muted">non renseignée</span>}</dd>
                      </div>
                      <div>
                        <dt>Validation</dt>
                        <dd>{f.date_validation ? formatDate(f.date_validation) : <span className="muted">non validée</span>}</dd>
                      </div>
                      <div>
                        <dt>Dernière modification</dt>
                        <dd>{formatDateTime(f.date_modification)}</dd>
                      </div>
                    </dl>

                    <div className="fiche-admin-actions">
                      <button type="button" className="btn btn-secondary btn-small" onClick={() => setEdition(f)}>
                        <PencilLine size={17} aria-hidden /> Modifier
                      </button>
                      {actions.map((act) => (
                        <button
                          key={act.action}
                          type="button"
                          className={act.primary ? 'btn btn-small' : 'btn btn-secondary btn-small'}
                          disabled={busyId === f.id}
                          onClick={() => decider(f, act)}
                        >
                          {busyId === f.id ? <Loader2 className="spin" size={17} aria-hidden /> : null}
                          {act.label}
                          <span className="sr-only"> {f.titre}</span>
                        </button>
                      ))}
                    </div>
                  </article>
                </li>
              );
            })}
          </ul>
          <Pagination pagination={liste.data.pagination} onChange={setPage} />
        </>
      )}

      <div className="notice notice-info help-note" role="note">
        <Info size={22} aria-hidden />
        <p>
          <strong>Rappel du fonctionnement</strong>
          Un diagnostic terminé avec suspicion reçoit automatiquement les fiches validées : d’abord celles de
          la maladie concernée, puis les conseils généraux, classés par priorité. Retirer une fiche la fait
          disparaître immédiatement de tous les diagnostics, sans effacer l’historique.
        </p>
      </div>
    </>
  );
}
