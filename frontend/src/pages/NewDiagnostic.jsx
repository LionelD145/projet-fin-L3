import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Camera,
  ImagePlus,
  Loader2,
  RefreshCw,
  Trash2,
  ScanSearch,
  AlertTriangle,
  Sun,
  Focus,
  ScanLine,
  UploadCloud,
} from 'lucide-react';
import { api } from '../services/api.js';
import { useAsync } from '../hooks/useAsync.js';
import { useToast } from '../hooks/ToastContext.jsx';
import useDocumentTitle from '../hooks/useDocumentTitle.js';
import PageHeader from '../components/PageHeader.jsx';
import Spinner from '../components/Spinner.jsx';
import ErrorNotice from '../components/ErrorNotice.jsx';
import SimulationBanner from '../components/SimulationBanner.jsx';

const ALLOWED = ['image/jpeg', 'image/png', 'image/webp'];

// Signes observables retenus avec les agronomes (colonne diagnostic.symptomes).
const SIGNES = [
  { code: 'feuilles_jaunes', label: 'Feuilles jaunissantes' },
  { code: 'fruits_taches', label: 'Fruits tachés ou pourris' },
  { code: 'branches_seches', label: 'Branches qui sèchent' },
  { code: 'deformation', label: 'Déformation des fruits' },
  { code: 'aucun', label: 'Aucun signe visible' },
];

const CONSEILS = [
  { icon: Sun, titre: 'Lumière du jour', texte: 'Évitez le contre-jour et l’ombre : la photo doit être bien éclairée.' },
  { icon: Focus, titre: 'Net et de près', texte: 'Cadrez une feuille, un rameau ou une cabosse, sans flou.' },
  { icon: ScanLine, titre: 'Une seule partie', texte: 'Une photo = une partie de la plante, pour un résultat plus clair.' },
];

// Vérifie que le navigateur sait réellement afficher le fichier (image non corrompue).
function canDisplay(url) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(true);
    img.onerror = () => resolve(false);
    img.src = url;
  });
}

const formatMo = (bytes) => `${(bytes / 1024 / 1024).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo`;

export default function NewDiagnostic() {
  useDocumentTitle('Nouveau diagnostic');
  const navigate = useNavigate();
  const toast = useToast();
  const status = useAsync((signal) => api.aiStatus(signal), []);
  const ai = status.data?.data;

  const [file, setFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [fileError, setFileError] = useState('');
  const [apiError, setApiError] = useState(null);
  const [organe, setOrgane] = useState('FEUILLE_JEUNE');
  const [signes, setSignes] = useState([]);
  const [localite, setLocalite] = useState('');
  const [progress, setProgress] = useState(null);

  function basculer(code) {
    setSignes((prev) => (prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]));
  } // null = pas d'envoi ; 0..1 = envoi en cours
  const [dragging, setDragging] = useState(false);
  const cameraRef = useRef(null);
  const galleryRef = useRef(null);

  // Libère l'aperçu quand on change d'image ou qu'on quitte la page.
  useEffect(() => () => previewUrl && URL.revokeObjectURL(previewUrl), [previewUrl]);

  const maxBytes = ai ? ai.max_upload_mb * 1024 * 1024 : 5 * 1024 * 1024;
  const busy = progress !== null;

  async function traiterFichier(picked) {
    if (!picked) return;
    setApiError(null);
    setFileError('');
    if (!ALLOWED.includes(picked.type)) {
      setFileError('Format refusé. Choisissez une image JPEG, PNG ou WebP.');
      return;
    }
    if (picked.size === 0) {
      setFileError('Ce fichier est vide. Choisissez une autre photographie.');
      return;
    }
    if (picked.size > maxBytes) {
      setFileError(
        `Image trop volumineuse (${formatMo(picked.size)}). La taille maximale est de ${formatMo(maxBytes)}. Choisissez une photo plus légère.`
      );
      return;
    }
    const url = URL.createObjectURL(picked);
    if (!(await canDisplay(url))) {
      URL.revokeObjectURL(url);
      setFileError('Cette image est illisible. Essayez une autre photographie.');
      return;
    }
    setFile(picked);
    setPreviewUrl(url);
  }

  async function onPick(e) {
    const picked = e.target.files?.[0];
    e.target.value = ''; // permet de re-sélectionner le même fichier
    await traiterFichier(picked);
  }

  function onDrop(e) {
    e.preventDefault();
    setDragging(false);
    if (busy) return;
    const picked = e.dataTransfer?.files?.[0];
    if (picked) traiterFichier(picked);
  }

  function removeFile() {
    setFile(null);
    setPreviewUrl('');
    setFileError('');
    setApiError(null);
  }

  async function onSubmit() {
    if (!file || busy) return;
    setApiError(null);
    setProgress(0);
    try {
      const r = await api.createDiagnostic(file, setProgress, {
      organe,
      localite,
      symptomes: signes.join(','),
    });
      toast.success('Photo envoyée. Analyse en cours.');
      navigate(`/diagnostics/${r.data.diagnostic.id}/resultat`);
    } catch (err) {
      setApiError(err);
      setProgress(null);
    }
  }

  const notConfigured = ai && !ai.configured;
  const uploadDone = progress !== null && progress >= 1;

  return (
    <>
      <PageHeader
        eyebrow="Étape 1 sur 3"
        title="Nouveau diagnostic"
        description="Envoyez une photographie de votre plant de cacaoyer. L’analyse prend quelques secondes."
      />

      {status.loading && !ai && <Spinner label="Vérification du service d’analyse…" />}
      <ErrorNotice error={status.error} onRetry={status.reload} />
      {ai?.mode === 'demo' && ai.configured && <SimulationBanner />}
      {notConfigured && (
        <div className="notice notice-warn" role="alert">
          <AlertTriangle size={22} aria-hidden />
          <p>
            <strong>Analyse indisponible pour le moment</strong>
            {ai.message}
          </p>
        </div>
      )}

      {ai && (
        <>
          <input ref={cameraRef} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" hidden onChange={onPick} />
          <input ref={galleryRef} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={onPick} />

          <div className="form-grid">
            <div className="field">
              <label htmlFor="diag-organe">Partie photographiée</label>
              <select
                id="diag-organe"
                className="input"
                value={organe}
                onChange={(e) => setOrgane(e.target.value)}
                disabled={busy}
              >
                <option value="FEUILLE_JEUNE">Jeune feuille</option>
                <option value="FEUILLE_AGEE">Feuille âgée</option>
                <option value="RAMEAU">Rameau ou tige</option>
                <option value="CABOSSE">Cabosse</option>
                <option value="ARBRE">Arbre entier</option>
              </select>
              <p className="hint">Les signes du swollen shoot ne se lisent pas sur les mêmes organes.</p>
            </div>
            <div className="field">
              <label htmlFor="diag-localite">Localité</label>
              <input
                id="diag-localite"
                className="input"
                type="text"
                value={localite}
                onChange={(e) => setLocalite(e.target.value)}
                placeholder="Village ou campement"
                maxLength={80}
                disabled={busy}
              />
              <p className="hint">Sert à situer les signalements sur la carte de la coopérative.</p>
            </div>
          </div>

          <fieldset className="field">
            <legend>Signes observés (facultatif)</legend>
            <div className="choice-row">
              {SIGNES.map((s) => (
                <label key={s.code} className="choice-field">
                  <input
                    type="checkbox"
                    checked={signes.includes(s.code)}
                    onChange={() => basculer(s.code)}
                    disabled={busy}
                  />
                  {s.label}
                </label>
              ))}
            </div>
            <p className="hint">Ce que vous voyez sur la photo aide l’agent à interpréter le résultat.</p>
          </fieldset>

          {!file ? (
            <>
              <div
                className={`drop ${dragging ? 'is-dragging' : ''}`}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (!busy) setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={onDrop}
              >
                <span className="drop-icon" aria-hidden="true">
                  <UploadCloud size={40} />
                </span>
                <div className="drop-text">
                  <p className="drop-title">Choisissez une photo de votre plant</p>
                  <p className="drop-sub">
                    Glissez une image ici, ou utilisez un bouton. JPEG, PNG ou WebP, {formatMo(maxBytes)} maximum.
                  </p>
                </div>
                <div className="drop-actions">
                  <button type="button" className="btn" onClick={() => cameraRef.current?.click()} disabled={notConfigured}>
                    <Camera size={20} aria-hidden /> Prendre une photo
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => galleryRef.current?.click()}
                    disabled={notConfigured}
                  >
                    <ImagePlus size={20} aria-hidden /> Choisir dans la galerie
                  </button>
                </div>
              </div>

              <ul className="tips-grid" aria-label="Conseils pour une bonne photo">
                {CONSEILS.map(({ icon: Icon, titre, texte }) => (
                  <li key={titre}>
                    <span className="tip-icon" aria-hidden="true">
                      <Icon size={20} />
                    </span>
                    <strong>{titre}</strong>
                    <span>{texte}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <div className="preview-wrap">
              <div className="preview">
                <img src={previewUrl} alt="Aperçu de la photographie sélectionnée" />
              </div>
              <div className="preview-bar">
                <span className="preview-name">
                  {file.name} · {formatMo(file.size)}
                </span>
                <span className="preview-actions">
                  <button type="button" className="btn btn-secondary btn-small" onClick={() => galleryRef.current?.click()} disabled={busy}>
                    <RefreshCw size={16} aria-hidden /> Remplacer
                  </button>
                  <button type="button" className="btn btn-secondary btn-small" onClick={removeFile} disabled={busy}>
                    <Trash2 size={16} aria-hidden /> Retirer
                  </button>
                </span>
              </div>
            </div>
          )}

          {fileError && (
            <div className="notice notice-error" role="alert">
              <AlertTriangle size={22} aria-hidden />
              <p>{fileError}</p>
            </div>
          )}
          <ErrorNotice error={apiError} />

          {busy && (
            <div className="upload-status" role="status" aria-live="polite">
              <div className={`progress ${uploadDone ? 'progress-indeterminate' : ''}`} aria-hidden>
                <div style={uploadDone ? undefined : { width: `${Math.round(progress * 100)}%` }} />
              </div>
              <p>{uploadDone ? 'Photo reçue, enregistrement du diagnostic…' : `Envoi de la photo : ${Math.round(progress * 100)} %`}</p>
            </div>
          )}

          {file && !busy && (
            <div className="submit-bar">
              <div>
                <p className="submit-title">Photo prête à être analysée</p>
                <p className="submit-sub">L’indication sera affichée à l’écran dès la fin de l’analyse.</p>
              </div>
              <button type="button" className="btn" onClick={onSubmit} disabled={notConfigured}>
                <ScanSearch size={20} aria-hidden /> Lancer l’analyse
              </button>
            </div>
          )}

          {!file && (
            <div className="notice notice-info" role="note">
              <Camera size={22} aria-hidden />
              <p>
                <strong>Aucune photo n’est analysée sans votre action</strong>
                Votre photo reste privée : elle n’est visible que par vous et, en cas de suivi, par un agent
                de la coopérative. Elle n’est jamais publiée.
              </p>
            </div>
          )}
        </>
      )}
    </>
  );
}
