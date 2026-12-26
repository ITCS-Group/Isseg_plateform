import type { GroupeElectrogene } from "@/lib/types/energie";
import { formatLitres, remplissage } from "../_lib/energie";

/** Niveau du réservoir ; la barre double le texte, elle ne le remplace pas. */
export function Niveau({ groupe: g }: { groupe: GroupeElectrogene }) {
  if (g.niveauActuelLitres === null) {
    return <p className="text-sm text-navy/60">Niveau inconnu, réservoir de {formatLitres(g.capaciteLitres)}</p>;
  }
  return (
    <div>
      <p className="text-sm text-navy">
        <span className="font-semibold tabular-nums">{formatLitres(g.niveauActuelLitres)}</span> sur{" "}
        {formatLitres(g.capaciteLitres)}
      </p>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-navy/10" aria-hidden="true">
        <div
          className={`h-full rounded-full ${g.alerteActive ? "bg-status-red" : "bg-status-green"}`}
          style={{ width: `${remplissage(g)}%` }}
        />
      </div>
    </div>
  );
}
