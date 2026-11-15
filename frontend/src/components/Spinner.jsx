import { Loader2 } from 'lucide-react';

export default function Spinner({ label = 'Chargement…' }) {
  return (
    <div className="loading" role="status">
      <Loader2 className="spin" size={26} aria-hidden />
      <span>{label}</span>
    </div>
  );
}
