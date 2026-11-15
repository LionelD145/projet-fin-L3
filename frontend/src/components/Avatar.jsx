// Initiales d'un nom, affichées dans une pastille (reconnaître d'un coup d'œil qui est connecté).
function initials(nom = '') {
  const parts = String(nom)
    .replace(/\[DEMO\]/gi, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function Avatar({ nom, size = 40, tone = 'leaf' }) {
  return (
    <span className={`avatar avatar-${tone}`} style={{ width: size, height: size, fontSize: Math.round(size / 2.6) }} aria-hidden="true">
      {initials(nom)}
    </span>
  );
}
