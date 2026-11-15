import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpenCheck, Camera, Info, Search, ShieldCheck } from 'lucide-react';
import { api } from '../services/api.js';
import { useAsync } from '../hooks/useAsync.js';
import { useAuth } from '../hooks/AuthContext.jsx';
import useDocumentTitle from '../hooks/useDocumentTitle.js';
import PageHeader from '../components/PageHeader.jsx';
import ErrorNotice from '../components/ErrorNotice.jsx';
import EmptyState from '../components/EmptyState.jsx';
import FicheCard from '../components/FicheCard.jsx';
import { SkeletonCards } from '../components/Skeleton.jsx';
import { CategoryIcon } from '../components/StatusBadges.jsx';
import { CATEGORIE_LABELS, STATUT_FICHE_LABELS } from '../utils/format.js';

const CATEGORIES = ['action', 'surveillance', 'prevention', 'information'];
const STATUTS = ['validee', 'brouillon', 'retiree'];

// Producteur : uniquement les fiches validées (le serveur applique ce filtre).
// Agent : toutes les fiches, avec leur source et leur statut de validation.
export default function Fiches() {
  const { user } = useAuth();
  const isAgent = user.role === 'AGENT';
  useDocumentTitle(isAgent ? 'Fiches agronomiques' : 'Recommandations');

  const [categorie, setCategorie] = useState('');
  const [statut, setStatut] = useState('');
  const [saisie, setSaisie] = useState('');
  const [recherche, setRecherche] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setRecherche(saisie.trim()), 320);
    return () => clearTimeout(t);
  }, [saisie]);

  const { data, error, loading, reload } = useAsync(
    (signal) => api.listFiches({ categorie, ...(isAgent ? { statut, q: recherche } : {}) }, signal),
    [categorie, statut, recherche, isAgent]
  );

  const fiches = data?.data || [];
  const filtreActif = Boolean(categorie || statut || recherche);

  const reinitialiser = () => {
    setCategorie('');
    setStatut('');
    setSaisie('');
    setRecherche('');
  };

  return (
    <>
      <PageHeader
        eyebrow={isAgent ? 'Espace agent' : 'Vos conseils'}
        title={isAgent ? 'Fiches agronomiques' : 'Recommandations'}
        description={
          isAgent
            ? 'Toutes les fiches, avec leur source et leur statut de validation. Seules les fiches validées sont montrées aux producteurs.'
            : 'Conseils issus de fiches vérifiées. Ils sont aussi rappelés, adaptés à la maladie détectée, dans le détail d’un diagnostic avec suspicion.'
        }
        actions={
          !isAgent && (
            <Link to="/diagnostics/nouveau" className="btn btn-pod">
              <Camera size={20} aria-hidden /> Nouveau diagnostic
            </Link>
          )
        }
      />

      {!isAgent && (
        <div className="notice notice-info" role="note">
          <ShieldCheck size={22} aria-hidden />
          <p>
            <strong>Des conseils vérifiés, jamais un avis médical</strong>
            Chaque fiche est publiée par la coopérative avec sa source et sa date de validation. Elle complète
            l’indication automatique, mais ne la remplace pas : en cas de doute, faites examiner le plant par un
            agent ou un technicien.
          </p>
        </div>
      )}

      {isAgent && (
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
              placeholder="Rechercher un titre ou un contenu…"
              value={saisie}
              onChange={(e) => setSaisie(e.target.value)}
            />
          </div>
          <div className="filters" role="group" aria-label="Filtrer par statut">
            <button type="button" className="chip" aria-pressed={statut === ''} onClick={() => setStatut('')}>
              Tous les statuts
            </button>
            {STATUTS.map((st) => (
              <button key={st} type="button" className="chip" aria-pressed={statut === st} onClick={() => setStatut(st)}>
                {STATUT_FICHE_LABELS[st].replace(' (non validée)', '')}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="filters" role="group" aria-label="Filtrer par catégorie">
        <button type="button" className="chip" aria-pressed={categorie === ''} onClick={() => setCategorie('')}>
          Toutes les catégories
        </button>
        {CATEGORIES.map((c) => (
          <button key={c} type="button" className="chip chip-icon" aria-pressed={categorie === c} onClick={() => setCategorie(c)}>
            <CategoryIcon categorie={c} size={16} />
            {CATEGORIE_LABELS[c]}
          </button>
        ))}
      </div>

      {loading && !data && <SkeletonCards count={2} />}
      <ErrorNotice error={error} onRetry={reload} />

      {data && fiches.length === 0 && (
        <EmptyState
          icon={BookOpenCheck}
          title={filtreActif ? 'Aucune fiche ne correspond à ces filtres' : 'Aucune recommandation publiée pour le moment'}
          action={
            filtreActif ? (
              <button type="button" className="btn btn-secondary" onClick={reinitialiser}>
                Réinitialiser les filtres
              </button>
            ) : null
          }
        >
          {filtreActif
            ? 'Essayez une autre catégorie ou effacez la recherche.'
            : isAgent
              ? 'Les fiches rédigées et validées par l’administrateur apparaîtront ici.'
              : 'Les recommandations seront publiées ici lorsqu’elles auront été vérifiées à partir de références agronomiques fiables.'}
        </EmptyState>
      )}

      {fiches.length > 0 && (
        <p className="result-count" role="status">
          {fiches.length} {fiches.length > 1 ? 'fiches affichées' : 'fiche affichée'}
          {isAgent && ' · seules les fiches validées sont montrées aux producteurs'}
        </p>
      )}

      {fiches.length > 0 && (
        <div className="fiche-grid">
          {fiches.map((f, i) => (
            <FicheCard key={f.id} fiche={f} index={i + 1} />
          ))}
        </div>
      )}

      {!isAgent && fiches.length > 0 && (
        <div className="notice notice-info" role="note">
          <Info size={22} aria-hidden />
          <p>
            Ces conseils sont généraux. Pour un conseil adapté à votre situation, ouvrez le détail d’un
            diagnostic : les fiches proposées y correspondent à la maladie détectée.
          </p>
        </div>
      )}
    </>
  );
}
