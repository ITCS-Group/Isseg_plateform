"use client";

import Link from "next/link";
import { useAuthStore } from "@/lib/auth";
import type { ResultatAnnuelResume } from "@/lib/types/notes-etudiant";
import type { AnneeUniversitaireResponseDto, ClasseResponseDto } from "@/lib/types/referentiels";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { StatusBadge } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { formatNombre, formatNote } from "@/app/etudiant/_lib/notes";
import { PAGE_MAQUETTES, PAGE_REGLES, ROLES_REGLES } from "@/app/pedagogie/_lib/regles-calcul";
import { BADGE_A_FAIRE, BADGE_NEUTRE } from "@/components/diplomes/signataire";

const LIEN = "font-medium text-navy underline underline-offset-2";

const identifiant = (r: ResultatAnnuelResume) => r.matricule ?? r.ine ?? "Sans matricule";

/** « Complet » reste neutre : le calcul est terminé, pas forcément réussi. */
function Etat({ complet }: { complet: boolean }) {
  return complet ? (
    <StatusBadge label="Complet" className={BADGE_NEUTRE} />
  ) : (
    <StatusBadge label="Provisoire" className={BADGE_A_FAIRE} />
  );
}

/**
 * Le calcul attend une saisie de la DGA Études : règles de la filière, ou
 * coefficient et crédits d'un cours publié. Nul pour tout autre échec. L'API
 * répond 409 dans les deux cas et ne les distingue que par son message.
 */
function saisieManquante(message: string): "regles" | "maquettes" | null {
  if (message.startsWith("Les paramètres de calcul")) return "regles";
  if (message.startsWith("Coefficient et crédits")) return "maquettes";
  return null;
}

function CalculImpossible({
  manque,
  message,
  classe,
  annee,
}: {
  manque: "regles" | "maquettes";
  message: string;
  classe: ClasseResponseDto;
  annee: AnneeUniversitaireResponseDto;
}) {
  const { user } = useAuthStore();
  const saisit = ROLES_REGLES.some((r) => user?.roles.includes(r));
  const regles = manque === "regles";
  return (
    <div className="mt-4 rounded-2xl border border-gold/40 bg-gold/10 p-4 text-sm text-navy">
      <p className="font-medium">Les résultats ne peuvent pas encore être calculés</p>
      <p className="mt-1 break-words">
        {regles
          ? `Les règles de calcul de la filière ${classe.filiere.nom} ne sont pas saisies pour ${annee.libelle}.${saisit ? "" : " La DGA Études doit les saisir."}`
          : message}
      </p>
      {saisit && (
        <p className="mt-2">
          <Link href={regles ? `${PAGE_REGLES}/${classe.filiereId}/${annee.id}` : PAGE_MAQUETTES} className={LIEN}>
            {regles ? "Saisir les règles de calcul" : "Compléter la maquette des cours"}
          </Link>
        </p>
      )}
    </div>
  );
}

/** Résultats des étudiants d'une classe pour une année, par nom — GET /resultats-annuels/classes/:classeId. */
export function ResultatsClasse({ base, classeId, anneeId }: { base: string; classeId: string; anneeId: string }) {
  const { accessToken: token } = useAuthStore();
  const classe = useResource<ClasseResponseDto>(`/classes/${encodeURIComponent(classeId)}`, token);
  const annee = useResource<AnneeUniversitaireResponseDto>(
    `/annees-universitaires/${encodeURIComponent(anneeId)}`,
    token,
  );
  const contexte = [classe, annee].find((r) => r.status !== "ready");
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<ResultatAnnuelResume>(
    `/resultats-annuels/classes/${encodeURIComponent(classeId)}`,
    { token, params: { anneeId }, enabled: !!token && !contexte },
  );
  const manque = status === "error" ? saisieManquante(error) : null;
  const provisoires = data?.some((r) => !r.complet);
  const fiche = (r: ResultatAnnuelResume) => `${base}/${classeId}/${anneeId}/${r.etudiantId}`;

  return (
    <div>
      <BackLink href={`${base}?annee=${encodeURIComponent(anneeId)}`} label="Retour aux classes" />
      {contexte?.status === "loading" && <LoadingState label="Chargement de la classe…" />}
      {contexte?.status === "error" && <ErrorState message={contexte.error} onRetry={contexte.reload} />}
      {!contexte && classe.data && annee.data && (
        <>
          <div className="mt-3">
            <PageHeader
              title={`Résultats annuels : ${classe.data.libelle}`}
              description={`${annee.data.libelle} · ${classe.data.filiere.nom} · ${classe.data.codeClasse}`}
            />
          </div>

          {status === "loading" && <LoadingState label="Calcul des résultats…" />}
          {status === "error" &&
            (manque ? (
              <CalculImpossible manque={manque} message={error} classe={classe.data} annee={annee.data} />
            ) : (
              <ErrorState message={error} onRetry={refetch} />
            ))}
          {status === "ready" && data?.length === 0 && (
            <EmptyState message={`Aucun étudiant n'est inscrit dans cette classe pour ${annee.data.libelle}.`} />
          )}
          {status === "ready" && data && data.length > 0 && (
            <>
              {provisoires && (
                <p className="mt-4 rounded-2xl border border-gold/40 bg-gold/10 p-4 text-sm text-navy">
                  Un résultat reste provisoire, sans moyenne générale ni mention, tant que tous les cours de
                  l&rsquo;année ne sont pas calculés. Ouvrez la fiche de l&rsquo;étudiant pour voir ce qui manque.
                </p>
              )}

              {/* Mobile et tablette : cartes empilées (à 768px, le menu ne laisse pas la place du tableau) */}
              <ul className="mt-4 space-y-3 lg:hidden">
                {data.map((r) => (
                  <li key={r.etudiantId}>
                    <Link
                      href={fiche(r)}
                      className="block rounded-2xl border border-navy/10 bg-white p-4 hover:border-navy/30"
                    >
                      <span className="flex items-start justify-between gap-2">
                        <span className="min-w-0">
                          <span className="block break-words font-medium text-navy">
                            {r.nom} {r.prenom}
                          </span>
                          <span className="block break-all text-xs text-navy/60">{identifiant(r)}</span>
                        </span>
                        <Etat complet={r.complet} />
                      </span>
                      <span className="mt-2 block text-sm text-navy">
                        Moyenne générale : <span className="font-semibold">{formatNote(r.moyenneGenerale)}</span>
                        {r.mention && `, ${r.mention}`}
                      </span>
                      <span className="block text-sm text-navy/70">
                        Crédits validés : {formatNombre(r.creditsValides)} sur {formatNombre(r.creditsInscrits)}
                      </span>
                      <span className="block text-sm text-navy/70">Cours non validés : {r.nombreDettes}</span>
                    </Link>
                  </li>
                ))}
              </ul>

              {/* Desktop : tableau */}
              <div className="mt-4 hidden overflow-x-auto rounded-2xl border border-navy/10 bg-white lg:block">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-navy/10 text-navy/60">
                    <tr>
                      <th className="px-4 py-3 font-medium">Étudiant</th>
                      <th className="px-4 py-3 text-right font-medium">Moyenne générale</th>
                      <th className="px-4 py-3 font-medium">Mention</th>
                      <th className="px-4 py-3 text-right font-medium">Crédits validés</th>
                      <th className="px-4 py-3 text-right font-medium">Cours non validés</th>
                      <th className="px-4 py-3 font-medium">Résultat</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.map((r) => (
                      <tr key={r.etudiantId} className="border-b border-navy/5 last:border-0">
                        <td className="break-words px-4 py-3">
                          <Link href={fiche(r)} className="font-medium text-navy underline-offset-2 hover:underline">
                            {r.nom} {r.prenom}
                          </Link>
                          <p className="text-xs text-navy/60">{identifiant(r)}</p>
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-medium text-navy">
                          {formatNote(r.moyenneGenerale)}
                        </td>
                        <td className="px-4 py-3 text-navy/70">{r.mention ?? "—"}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-right text-navy/70">
                          {formatNombre(r.creditsValides)} sur {formatNombre(r.creditsInscrits)}
                        </td>
                        <td className="px-4 py-3 text-right text-navy/70">{r.nombreDettes}</td>
                        <td className="px-4 py-3">
                          <Etat complet={r.complet} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="étudiant(s)" />}
            </>
          )}
        </>
      )}
    </div>
  );
}
