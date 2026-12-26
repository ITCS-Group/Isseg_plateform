"use client";

import Link from "next/link";
import { useAuthStore } from "@/lib/auth";
import type { LotNotes } from "@/lib/types/lots-notes";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { StatusBadge } from "@/app/bibliotheque/_components/ui";
import { SESSION_LABELS } from "@/app/etudiant/_lib/notes";
import { aFaire, badgeLot, etapeDuTitulaire, PAGE_LOTS, PAGE_LOTS_ENSEIGNANT } from "../_lib/lots-notes";

/**
 * Lots de notes d'une page de liste. Dans l'espace enseignant, une étape que le
 * compte valide par un autre rôle s'ouvre quand même dans l'espace Pédagogie.
 */
export function LotsTable({ lots, enseignant = false }: { lots: LotNotes[]; enseignant?: boolean }) {
  const roles = useAuthStore((s) => s.user?.roles ?? []);
  const attendu = (l: LotNotes) => aFaire(l.etapeCourante, roles, enseignant);
  const lien = (l: LotNotes) =>
    `${enseignant && (etapeDuTitulaire(l.etapeCourante) || !attendu(l)) ? PAGE_LOTS_ENSEIGNANT : PAGE_LOTS}/${l.id}`;
  return (
    <>
      {/* Mobile : cartes empilées */}
      <ul className="mt-4 space-y-3 md:hidden">
        {lots.map((l) => (
          <li key={l.id}>
            <Link
              href={lien(l)}
              className="block rounded-2xl border border-navy/10 bg-white p-4 hover:border-navy/30"
            >
              <p className="break-words font-medium text-navy">{l.coursTitre}</p>
              <p className="mt-1 break-words text-sm text-navy/60">
                {l.coursCode} · {l.classeLibelle}
              </p>
              <p className="mt-1 text-xs text-navy/60">
                {l.anneeLibelle}, {SESSION_LABELS[l.session].toLowerCase()}
              </p>
              <div className="mt-2">
                <StatusBadge {...badgeLot(l.etapeCourante, attendu(l))} />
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
              <th className="px-4 py-3 font-medium">Cours</th>
              <th className="px-4 py-3 font-medium">Classe</th>
              <th className="hidden px-4 py-3 font-medium lg:table-cell">Depuis le</th>
              <th className="px-4 py-3 font-medium">Étape</th>
            </tr>
          </thead>
          <tbody>
            {lots.map((l) => (
              <tr key={l.id} className="border-b border-navy/5 last:border-0">
                <td className="break-words px-4 py-3">
                  <Link
                    href={lien(l)}
                    className="font-medium text-navy underline-offset-2 hover:underline"
                  >
                    {l.coursTitre}
                  </Link>
                  <p className="text-xs text-navy/60">{l.coursCode}</p>
                </td>
                <td className="break-words px-4 py-3 text-navy/70">
                  {l.classeLibelle}
                  <p className="text-xs text-navy/60">
                    {l.anneeLibelle}, {SESSION_LABELS[l.session].toLowerCase()}
                  </p>
                </td>
                <td className="hidden whitespace-nowrap px-4 py-3 text-navy/70 lg:table-cell">
                  {formatDate(l.updatedAt)}
                </td>
                <td className="px-4 py-3">
                  <StatusBadge {...badgeLot(l.etapeCourante, attendu(l))} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
