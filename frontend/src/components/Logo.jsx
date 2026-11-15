// Logo original de l'application : une cabosse stylisée (dessin générique, sans lien avec une marque réelle).
export default function Logo({ size = 34 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect width="32" height="32" rx="8" fill="#D9971A" />
      <path d="M16 5c5 3 8 8 8 13s-3 9-8 9-8-4-8-9 3-10 8-13z" fill="#143D2E" />
      <path d="M16 8v17M16 13c-2 1-3 2-4 4M16 17c2 1 3 2 4 4" stroke="#D9971A" strokeWidth="1.6" strokeLinecap="round" fill="none" />
    </svg>
  );
}
