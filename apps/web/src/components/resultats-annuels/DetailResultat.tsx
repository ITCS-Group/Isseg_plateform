import type { ResultatAnnuel, ResultatCoursAnnuel } from "@/lib/types/notes-etudiant";
import { EmptyState } from "@/app/bibliotheque/_components/FetchStates";
import { StatusBadge } from "@/app/bibliotheque/_components/ui";
import { COURS_BADGES, formatNombre, formatNote } from "@/app/etudiant/_lib/notes";

function Indicateur({ label, valeur, precision }: { label: string; valeur: string; precision?: string | null }) {
  return (
    <div className="min-w-0 rounded-2xl border border-navy/10 bg-white p-5">
      <p className="text-sm text-navy/60">{label}</p>
      <p className="mt-1 break-words text-xl font-semibold text-navy lg:text-2xl">{valeur}</p>
      {precision && <p className="mt-1 break-words text-sm text-navy/60">{precision}</p>}
    </div>
  );
}

function Progression({ progression: p }: { progression: ResultatAnnuel["progression"] }) {
  const part =
    p.creditsObjectifDiplome > 0
      ? Math.min(100, Math.round((p.creditsCumules / p.creditsObjectifDiplome) * 100))
      : 0;
  return (
    <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-5" aria-labelledby="titre-progression">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="titre-progression" className="text-base font-semibold text-navy">
          Progression vers le diplôme
        </h2>
        <p className="text-sm text-navy/70">
          {formatNombre(p.creditsCumules)} crédits sur {formatNombre(p.creditsObjectifDiplome)}
        </p>
      </div>
      <div
        className="mt-3 h-2 overflow-hidden rounded-full bg-navy/10"
        role="progressbar"
        aria-labelledby="titre-progression"
        aria-valuenow={part}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className="h-full rounded-full bg-status-green" style={{ width: `${part}%` }} />
      </div>
      {p.anneesNonCalculees.length > 0 && (
        <p className="mt-2 text-sm text-navy/60">
          Années non comptées, leurs résultats n&rsquo;étant pas encore calculés : {p.anneesNonCalculees.join(", ")}.
        </p>
      )}
    </section>
  );
}

/** Précision affichée sous le titre d'un cours : motif du calcul en attente, ou note de rattrapage retenue. */
function precisionCours(c: ResultatCoursAnnuel): string | null {
  if (c.raison) return c.raison;
  if (c.rattrapageApplique) return `Rattrapage : ${formatNote(c.noteRattrapage)}`;
  return null;
}

function Cours({ cours }: { cours: ResultatCoursAnnuel[] }) {
  return (
    <section className="mt-6" aria-labelledby="titre-cours">
      <h2 id="titre-cours" className="text-base font-semibold text-navy">
        Résultats par cours
      </h2>
      {cours.length === 0 && <EmptyState message="Aucun cours de la classe n'a de notes pour cette année." />}

      {cours.length > 0 && (
        <>
          {/* Mobile et tablette : cartes empilées (à 768px, le menu ne laisse pas la place du tableau) */}
          <ul className="mt-3 space-y-3 lg:hidden">
            {cours.map((c) => (
              <li key={c.coursClasseId} className="rounded-2xl border border-navy/10 bg-white p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="break-words font-medium text-navy">{c.titre}</p>
                    <p className="text-xs text-navy/60">{c.codeCours}</p>
                  </div>
                  <StatusBadge {...COURS_BADGES[c.statut]} />
                </div>
                <p className="mt-2 text-sm text-navy">
                  Moyenne : <span className="font-semibold">{formatNote(c.moyenne)}</span>
                </p>
                <p className="text-sm text-navy/70">
                  Coefficient {formatNombre(c.coefficient)} · Crédits {formatNombre(c.creditsAcquis)} sur{" "}
                  {formatNombre(c.credits)}
                </p>
                {precisionCours(c) && (
                  <p className="mt-1 break-words text-xs text-navy/60">{precisionCours(c)}</p>
                )}
              </li>
            ))}
          </ul>

          {/* Desktop : tableau */}
          <div className="mt-3 hidden overflow-x-auto rounded-2xl border border-navy/10 bg-white lg:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-navy/10 text-navy/60">
                <tr>
                  <th className="px-4 py-3 font-medium">Cours</th>
                  <th className="px-4 py-3 text-right font-medium">Coefficient</th>
                  <th className="px-4 py-3 text-right font-medium">Moyenne</th>
                  <th className="px-4 py-3 text-right font-medium">Crédits</th>
                  <th className="px-4 py-3 font-medium">Résultat</th>
                </tr>
              </thead>
              <tbody>
                {cours.map((c) => (
                  <tr key={c.coursClasseId} className="border-b border-navy/5 last:border-0">
                    <td className="px-4 py-3">
                      <p className="font-medium text-navy">{c.titre}</p>
                      <p className="text-xs text-navy/60">{c.codeCours}</p>
                      {precisionCours(c) && <p className="mt-0.5 text-xs text-navy/60">{precisionCours(c)}</p>}
                    </td>
                    <td className="px-4 py-3 text-right text-navy/70">{formatNombre(c.coefficient)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-medium text-navy">
                      {formatNote(c.moyenne)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right text-navy/70">
                      {formatNombre(c.creditsAcquis)} sur {formatNombre(c.credits)}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge {...COURS_BADGES[c.statut]} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

/** Résultat annuel d'un étudiant, tel que lui-même et les services de l'ISSEG le lisent. */
export function DetailResultat({ resultat: r }: { resultat: ResultatAnnuel }) {
  return (
    <>
      {!r.complet && (
        <p className="mt-4 rounded-2xl border border-gold/40 bg-gold/10 p-4 text-sm text-navy">
          Résultats provisoires : la moyenne générale et la mention seront affichées quand tous les cours de
          l&rsquo;année seront calculés.
        </p>
      )}
      <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Indicateur
          label="Moyenne générale"
          valeur={formatNote(r.moyenneGenerale)}
          precision={r.mention && `Mention : ${r.mention}`}
        />
        <Indicateur
          label="Crédits validés"
          valeur={`${formatNombre(r.creditsValides)} sur ${formatNombre(r.creditsInscrits)}`}
        />
        <Indicateur
          label="Cours non validés"
          valeur={String(r.nombreDettes)}
          precision={r.dettes.map((d) => d.titre).join(", ")}
        />
      </div>
      <Progression progression={r.progression} />
      <Cours cours={r.cours} />
    </>
  );
}
