import { FlaskConical } from 'lucide-react';

export default function SimulationBanner({ children }) {
  return (
    <div className="notice notice-warn" role="note">
      <FlaskConical size={22} aria-hidden />
      <p>
        <strong>Mode démonstration : résultat simulé</strong>
        {children || 'Ce résultat ne provient pas d’une analyse réelle de la photo. Il sert uniquement à tester l’application et ne doit servir à aucune décision.'}
      </p>
    </div>
  );
}
