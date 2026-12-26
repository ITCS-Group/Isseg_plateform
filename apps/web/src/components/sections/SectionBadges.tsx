import { StatusBadge } from "@/app/bibliotheque/_components/ui";
import type { SectionAcademique } from "@/lib/types/sections";

/** État d'une section ; une section active et en fonctionnement n'affiche que l'absence de chef. */
export function SectionBadges({ section }: { section: SectionAcademique }) {
  return (
    <>
      {!section.actif && (
        <StatusBadge label="Désactivée" className="bg-status-neutral/10 text-status-neutral" />
      )}
      {section.actif && !section.operationnelle && (
        <StatusBadge label="Prévue" className="bg-status-neutral/10 text-status-neutral" />
      )}
      {section.actif && !section.chefSection && (
        <StatusBadge label="Sans chef" className="bg-status-orange/10 text-status-orange" />
      )}
    </>
  );
}
