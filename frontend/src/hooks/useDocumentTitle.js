import { useEffect } from 'react';

// Titre du document = nom de la page + application. Aide à s'orienter (onglet, lecteur d'écran).
const SUFFIX = 'COOPAGRI-AZA';

export default function useDocumentTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} · ${SUFFIX}` : SUFFIX;
  }, [title]);
}
