import Link from "next/link";
import type { CongeScolarite } from "@/lib/types/conges-scolarite";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { StatusBadge } from "@/app/bibliotheque/_components/ui";
import { libelleMotif, periodeConge } from "@/app/etudiant/_lib/conges";
import { CONGE_SCOLARITE_BADGES } from "../_lib/conges";

/** Demandes de congé d'une page de liste ; `base` est l'adresse des fiches de l'espace. */
export function CongesTable({ conges, base }: { conges: CongeScolarite[]; base: string }) {
  return (
    <>
      {/* Mobile : cartes empilées */}
      <ul className="mt-4 space-y-3 md:hidden">
        {conges.map((s) => (
          <li key={s.id}>
            <Link
              href={`${base}/${s.id}`}
              className="block rounded-2xl border border-navy/10 bg-white p-4 hover:border-navy/30"
            >
              <p className="break-words font-medium text-navy">
                {s.etudiant.prenom} {s.etudiant.nom}
              </p>
              <p className="mt-1 break-words text-sm text-navy/60">
                {libelleMotif(s.motif)}. {periodeConge(s)}
              </p>
              <p className="mt-1 text-xs text-navy/60">
                {s.etudiant.matricule ?? "Sans matricule"} · Créée le {formatDate(s.createdAt)}
              </p>
              <div className="mt-2">
                <StatusBadge {...CONGE_SCOLARITE_BADGES[s.statut]} />
              </div>
            </Link>
          </li>
        ))}
      </ul>

      {/* Tablette et desktop : tableau */}
      <div className="mt-4 hidden overflow-x-auto rounded-2xl border border-navy/10 bg-white md:block">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-navy/10 text-navy/50">
            <tr>
              <th className="px-4 py-3 font-medium">Étudiant</th>
              <th className="px-4 py-3 font-medium">Congé</th>
              <th className="hidden px-4 py-3 font-medium lg:table-cell">Créée le</th>
              <th className="px-4 py-3 font-medium">État</th>
            </tr>
          </thead>
          <tbody>
            {conges.map((s) => (
              <tr key={s.id} className="border-b border-navy/5 last:border-0">
                <td className="px-4 py-3">
                  <Link
                    href={`${base}/${s.id}`}
                    className="font-medium text-navy underline-offset-2 hover:underline"
                  >
                    {s.etudiant.prenom} {s.etudiant.nom}
                  </Link>
                  <p className="text-xs text-navy/60">{s.etudiant.matricule ?? "Sans matricule"}</p>
                </td>
                <td className="px-4 py-3 text-navy/70">
                  {libelleMotif(s.motif)}
                  <p className="text-xs text-navy/60">{periodeConge(s)}</p>
                </td>
                <td className="hidden whitespace-nowrap px-4 py-3 text-navy/70 lg:table-cell">
                  {formatDate(s.createdAt)}
                </td>
                <td className="px-4 py-3">
                  <StatusBadge {...CONGE_SCOLARITE_BADGES[s.statut]} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
