import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { StatusBadge } from "@/app/bibliotheque/_components/ui";
import { STATUT_DIPLOME_LABELS } from "@/app/scolarite/_lib/diplomes";
import type { ComparaisonDiplome } from "@/lib/types/authentifications";
import { CHAMPS, valeurLue } from "./authentifications";

const CONCORDANCE = {
  true: { label: "Identique", className: "bg-status-green/10 text-status-green" },
  false: { label: "Différent", className: "bg-status-red/10 text-status-red" },
  null: { label: "Non relevé", className: "bg-status-neutral/10 text-status-neutral" },
};

/** Diplôme présenté et diplôme délivré, champ par champ. La plateforme montre les écarts, elle ne conclut pas. */
export function TableComparaison({ comparaison: c }: { comparaison: ComparaisonDiplome }) {
  return (
    <div className="mt-3">
      <p className="text-sm text-navy">
        Diplôme {c.numero ?? "sans numéro"}, {STATUT_DIPLOME_LABELS[c.statutDiplome].toLowerCase()}.
      </p>
      {c.revoqueLe ? (
        <p className="mt-2 rounded-xl bg-status-red/10 p-3 text-sm text-navy">
          Ce diplôme a été annulé ou révoqué le {formatDate(c.revoqueLe)} : il ne peut pas être déclaré authentique.
        </p>
      ) : (
        c.statutDiplome !== "DELIVRE" && (
          <p className="mt-2 rounded-xl bg-status-orange/10 p-3 text-sm text-navy">
            Ce diplôme n&rsquo;a pas été remis : il ne peut pas être déclaré authentique.
          </p>
        )
      )}
      <ul className="mt-3 divide-y divide-navy/10 rounded-xl border border-navy/10">
        {c.champs.map((e) => (
          <li key={e.champ} className="p-3">
            <p className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium text-navy">{CHAMPS[e.champ]}</span>
              <StatusBadge {...CONCORDANCE[`${e.concorde}`]} />
            </p>
            <dl className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="min-w-0">
                <dt className="text-xs text-navy/60">Diplôme présenté</dt>
                <dd className="break-words text-sm text-navy">{valeurLue(e.presente)}</dd>
              </div>
              <div className="min-w-0">
                <dt className="text-xs text-navy/60">Diplôme délivré</dt>
                <dd className="break-words text-sm text-navy">{valeurLue(e.delivre)}</dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>
      {c.fichierIdentique !== null && (
        <p className="mt-3 text-sm text-navy/70">
          {c.fichierIdentique
            ? "Le fichier joint est exactement le PDF archivé par l'ISSEG."
            : "Le fichier joint n'est pas le PDF archivé, ce qui est normal pour un original papier numérisé."}
        </p>
      )}
    </div>
  );
}
