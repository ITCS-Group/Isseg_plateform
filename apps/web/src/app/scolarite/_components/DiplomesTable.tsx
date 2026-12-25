import Link from "next/link";
import type { DiplomeInstruit } from "@/lib/types/diplomes";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { StatusBadge } from "@/app/bibliotheque/_components/ui";

/** Diplômes d'une page de liste ; `base` et `badge` sont ceux de l'espace qui l'affiche. */
export function DiplomesTable({
  diplomes,
  base,
  badge,
}: {
  diplomes: DiplomeInstruit[];
  base: string;
  badge: (diplome: DiplomeInstruit) => { label: string; className: string };
}) {
  return (
    <>
      {/* Mobile : cartes empilées */}
      <ul className="mt-4 space-y-3 md:hidden">
        {diplomes.map((d) => (
          <li key={d.id}>
            <Link
              href={`${base}/${d.id}`}
              className="block rounded-2xl border border-navy/10 bg-white p-4 hover:border-navy/30"
            >
              <p className="break-words font-medium text-navy">
                {d.etudiant.prenom} {d.etudiant.nom}
              </p>
              <p className="mt-1 break-words text-sm text-navy/60">{d.intitule}</p>
              <p className="mt-1 text-xs text-navy/60">
                {d.etudiant.matricule ?? "Sans matricule"} · {d.anneeLibelle}
              </p>
              <div className="mt-2">
                <StatusBadge {...badge(d)} />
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
              <th className="px-4 py-3 font-medium">Diplôme</th>
              <th className="hidden px-4 py-3 font-medium lg:table-cell">Signé par le département le</th>
              <th className="px-4 py-3 font-medium">État</th>
            </tr>
          </thead>
          <tbody>
            {diplomes.map((d) => (
              <tr key={d.id} className="border-b border-navy/5 last:border-0">
                <td className="px-4 py-3">
                  <Link
                    href={`${base}/${d.id}`}
                    className="font-medium text-navy underline-offset-2 hover:underline"
                  >
                    {d.etudiant.prenom} {d.etudiant.nom}
                  </Link>
                  <p className="text-xs text-navy/60">{d.etudiant.matricule ?? "Sans matricule"}</p>
                </td>
                <td className="break-words px-4 py-3 text-navy/70">
                  {d.intitule}
                  <p className="text-xs text-navy/60">{d.anneeLibelle}</p>
                </td>
                <td className="hidden whitespace-nowrap px-4 py-3 text-navy/70 lg:table-cell">
                  {formatDate(d.signatureDepartement?.le)}
                </td>
                <td className="px-4 py-3">
                  <StatusBadge {...badge(d)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
