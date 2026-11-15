// Squelettes de chargement : ils dessinent la forme du contenu qui arrive, ce qui évite le
// « saut » de mise en page et rend l'attente plus courte à percevoir qu'un simple texte.
export function SkeletonLine({ width = '100%', height = 14 }) {
  return <span className="sk-line" style={{ width, height }} aria-hidden="true" />;
}

export function SkeletonList({ rows = 3, lines = 2 }) {
  return (
    <div className="sk-list" role="status" aria-label="Chargement du contenu">
      {Array.from({ length: rows }).map((_, i) => (
        <div className="sk-row" key={i}>
          <span className="sk-thumb" aria-hidden="true" />
          <div className="sk-body">
            <SkeletonLine width={`${55 + ((i * 17) % 30)}%`} height={16} />
            {Array.from({ length: lines }).map((__, j) => (
              <SkeletonLine key={j} width={`${70 + ((j * 13 + i * 7) % 25)}%`} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export function SkeletonCards({ count = 2 }) {
  return (
    <div className="sk-cards" role="status" aria-label="Chargement du contenu">
      {Array.from({ length: count }).map((_, i) => (
        <div className="sk-card" key={i}>
          <SkeletonLine width="35%" height={12} />
          <SkeletonLine width={`${60 + i * 10}%`} height={20} />
          <SkeletonLine width="100%" />
          <SkeletonLine width="88%" />
          <SkeletonLine width="45%" />
        </div>
      ))}
    </div>
  );
}
