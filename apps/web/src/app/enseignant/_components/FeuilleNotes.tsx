"use client";

import { useEffect, useState, type FormEvent } from "react";
import { apiFetch, ApiError } from "@/lib/api";
import { useAuthStore } from "@/lib/auth";
import type { EtudiantFeuille } from "@/lib/types/feuille-notes";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import {
  Field,
  INPUT_CLASS,
  PRIMARY_BUTTON_CLASS,
  SECONDARY_BUTTON_CLASS,
  SuccessMessage,
} from "@/app/bibliotheque/_components/ui";
import { mutationErrorMessage } from "@/app/bibliotheque/_lib/useResource";
import { formatNombre, formatNote } from "@/app/etudiant/_lib/notes";
import { lireNote } from "../_lib/saisie";

type NoteEnregistree = { id: string; noteBrute: number };

/**
 * Notes d'une épreuve, une page d'étudiants à la fois. L'API enregistre note
 * par note : l'envoi est séquentiel, sans nouvel essai automatique, et ce qui
 * n'est pas passé reste à l'écran. À monter avec une `key` par épreuve et année.
 */
export function FeuilleNotes({
  coursClasseId,
  anneeId,
  epreuveId,
  verrouille,
  onSaisieEnCours,
}: {
  coursClasseId: string;
  anneeId: string;
  epreuveId: string;
  /** Lot soumis au circuit : l'API refuse toute écriture. */
  verrouille: boolean;
  /** Vrai tant que des notes tapées ne sont pas enregistrées. */
  onSaisieEnCours: (enCours: boolean) => void;
}) {
  const { accessToken } = useAuthStore();
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<EtudiantFeuille>(
    `/cours-classes/${coursClasseId}/etudiants`,
    { token: accessToken, limit: 20, params: { anneeId }, enabled: !!accessToken },
  );
  /** Notes enregistrées depuis le chargement de la page. */
  const [recentes, setRecentes] = useState<Record<string, NoteEnregistree>>({});
  const [saisies, setSaisies] = useState<Record<string, string>>({});
  const [refus, setRefus] = useState<Record<string, string>>({});
  const [motif, setMotif] = useState("");
  const [progression, setProgression] = useState<{ faites: number; total: number } | null>(null);
  const [message, setMessage] = useState("");
  const [arret, setArret] = useState("");

  const enregistree = (e: EtudiantFeuille): NoteEnregistree | undefined =>
    recentes[e.inscriptionId] ?? e.notes.find((n) => n.epreuveId === epreuveId);

  const modifiees = (data ?? []).filter((e) => {
    const saisie = saisies[e.inscriptionId];
    if (saisie === undefined) return false;
    const note = enregistree(e);
    return note ? lireNote(saisie) !== note.noteBrute : saisie.trim() !== "";
  });
  const invalides = modifiees.filter((e) => lireNote(saisies[e.inscriptionId]) === null);
  const corrige = modifiees.some((e) => enregistree(e));
  const enCours = modifiees.length > 0;

  useEffect(() => {
    onSaisieEnCours(enCours);
    if (!enCours) return;
    const prevenir = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", prevenir);
    return () => window.removeEventListener("beforeunload", prevenir);
  }, [enCours, onSaisieEnCours]);

  async function enregistrer(ev: FormEvent) {
    ev.preventDefault();
    if (progression || !enCours || invalides.length > 0) return;
    setMessage("");
    setArret("");
    setRefus({});
    let faites = 0;
    let refusees = 0;
    for (const e of modifiees) {
      setProgression({ faites, total: modifiees.length });
      const noteBrute = lireNote(saisies[e.inscriptionId]) as number;
      const existante = enregistree(e);
      // Relu à chaque envoi : la session peut être renouvelée en cours de route.
      const token = useAuthStore.getState().accessToken;
      try {
        const note = existante
          ? await apiFetch<NoteEnregistree>(`/notes-etudiant/${existante.id}`, {
              method: "PATCH",
              token,
              body: { noteBrute, ...(motif.trim() ? { motif: motif.trim() } : {}) },
            })
          : await apiFetch<NoteEnregistree>("/notes-etudiant", {
              method: "POST",
              token,
              body: { epreuveId, inscriptionId: e.inscriptionId, noteBrute },
            });
        faites += 1;
        setRecentes((r) => ({ ...r, [e.inscriptionId]: { id: note.id, noteBrute: note.noteBrute } }));
      } catch (err) {
        // Refus propre à cette note : les suivantes peuvent passer. Sinon
        // (réseau, serveur, session, trop de requêtes), on s'arrête là.
        if (err instanceof ApiError && [400, 404, 409].includes(err.status)) {
          refusees += 1;
          setRefus((r) => ({ ...r, [e.inscriptionId]: mutationErrorMessage(err) }));
        } else {
          setArret(mutationErrorMessage(err));
          break;
        }
      }
    }
    setProgression(null);
    if (faites > 0) setMessage(`${faites} note(s) enregistrée(s).`);
    if (faites > 0 && refusees === 0) setMotif("");
  }

  function actualiser() {
    setRecentes({});
    setRefus({});
    setArret("");
    setMessage("");
    refetch();
  }

  function annuler() {
    setSaisies({});
    setRefus({});
    setArret("");
    setMotif("");
  }

  if (!data && status === "loading") return <LoadingState label="Chargement des étudiants…" />;
  if (status === "error") return <ErrorState message={error} onRetry={refetch} />;
  if (!data?.length) return <EmptyState message="Aucun étudiant inscrit dans cette classe pour cette année." />;

  return (
    <form onSubmit={enregistrer} noValidate className="mt-3" aria-busy={!!progression}>
      <ul className="divide-y divide-navy/10">
        {data.map((e) => {
          const note = enregistree(e);
          const saisie = saisies[e.inscriptionId] ?? (note ? formatNombre(note.noteBrute) : "");
          const invalide = invalides.includes(e);
          const erreur = invalide
            ? note && !saisie.trim()
              ? "Une note enregistrée se modifie, elle ne s'efface pas."
              : "Note entre 0 et 20, deux décimales au plus."
            : refus[e.inscriptionId];
          const champ = `note-${e.inscriptionId}`;
          return (
            <li key={e.inscriptionId} className="py-3">
              <div className="flex items-center justify-between gap-4">
                <label htmlFor={champ} className="min-w-0">
                  <span className="block break-words text-sm font-medium text-navy">
                    {e.prenom} {e.nom}
                  </span>
                  <span className="block text-xs text-navy/60">
                    {e.matricule ?? "Sans matricule"}
                    {!e.estActive && ", inscription inactive"}
                  </span>
                </label>
                {verrouille ? (
                  <span className="flex-shrink-0 text-sm text-navy">{formatNote(note?.noteBrute)}</span>
                ) : (
                  <span className="flex flex-shrink-0 items-center gap-2 text-sm text-navy/60">
                    <input
                      id={champ}
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      value={saisie}
                      disabled={!!progression}
                      aria-invalid={!!erreur}
                      aria-describedby={erreur ? `${champ}-erreur` : undefined}
                      onChange={(ev) => {
                        const valeur = ev.target.value;
                        setMessage("");
                        setSaisies((s) => ({ ...s, [e.inscriptionId]: valeur }));
                      }}
                      className={`w-20 rounded-lg border bg-white px-3 py-2 text-right text-sm text-navy focus:outline-none focus:ring-1 disabled:bg-page ${
                        erreur
                          ? "border-status-red focus:border-status-red focus:ring-status-red"
                          : modifiees.includes(e)
                            ? "border-status-orange focus:border-status-orange focus:ring-status-orange"
                            : "border-navy/20 focus:border-navy focus:ring-navy"
                      }`}
                    />
                    / 20
                  </span>
                )}
              </div>
              {erreur && (
                <p id={`${champ}-erreur`} className="mt-1 text-xs text-status-red sm:text-right">
                  {erreur}
                </p>
              )}
            </li>
          );
        })}
      </ul>

      {corrige && (
        <div className="mt-3">
          <Field label="Motif de la modification (facultatif)" htmlFor="motif-notes" hint="Conservé dans l'historique des notes déjà enregistrées que vous changez.">
            <input
              id="motif-notes"
              type="text"
              value={motif}
              disabled={!!progression}
              onChange={(e) => setMotif(e.target.value)}
              className={INPUT_CLASS}
            />
          </Field>
        </div>
      )}

      <div aria-live="polite">{message && <SuccessMessage>{message}</SuccessMessage>}</div>
      {arret && (
        <>
          <ErrorState message={`Enregistrement interrompu. ${arret}`} />
          <p className="mt-2 text-sm text-navy/60">
            Les notes en orange ne sont pas confirmées. Réessayez : une note déjà reçue ne sera pas enregistrée deux fois.
          </p>
        </>
      )}
      {Object.keys(refus).length > 0 && !progression && (
        <button type="button" onClick={actualiser} className={`${SECONDARY_BUTTON_CLASS} mt-3 w-full sm:w-auto`}>
          Actualiser les notes
        </button>
      )}

      {enCours ? (
        <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
          <button type="submit" disabled={!!progression || invalides.length > 0} className={PRIMARY_BUTTON_CLASS}>
            {progression
              ? `Enregistrement ${progression.faites + 1} / ${progression.total}…`
              : `Enregistrer ${modifiees.length} note(s)`}
          </button>
          <button type="button" onClick={annuler} disabled={!!progression} className={SECONDARY_BUTTON_CLASS}>
            Annuler la saisie
          </button>
          <p className="text-xs text-navy/60">Enregistrez ou annulez avant de changer de page ou d&rsquo;épreuve.</p>
        </div>
      ) : (
        meta && (
          <PaginationBar
            meta={meta}
            onPageChange={(p) => {
              setSaisies({});
              setRefus({});
              setMessage("");
              setPage(p);
            }}
            itemLabel="étudiant(s)"
          />
        )
      )}
    </form>
  );
}
