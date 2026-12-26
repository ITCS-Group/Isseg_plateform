"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { useAuthStore } from "@/lib/auth";
import type { CorrectionNotes } from "@/lib/types/corrections-notes";
import type { LotNotesDetail, NoteEtudiantLigne } from "@/lib/types/lots-notes";
import type { ReclamationInstruiteDetail } from "@/lib/types/notes-etudiant";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { useSubmit } from "@/app/admin/referentiels/_lib/useSubmit";
import { BackLink } from "@/app/bibliotheque/_components/BackLink";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PageHeader } from "@/app/bibliotheque/_components/PageHeader";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { Field, INPUT_CLASS, PRIMARY_BUTTON_CLASS } from "@/app/bibliotheque/_components/ui";
import { useResource } from "@/app/bibliotheque/_lib/useResource";
import { lireNote } from "@/app/enseignant/_lib/saisie";
import { EPREUVE_LABELS, formatNombre, SESSION_LABELS } from "@/app/etudiant/_lib/notes";
import { LIGNES_CORRECTION_MAX, lienCorrection, MOTIF_CORRECTION_MAX } from "../_lib/corrections";
import { PAGE_LOTS, PAGE_LOTS_ENSEIGNANT } from "../_lib/lots-notes";
import { PAGE_RECLAMATIONS } from "../_lib/reclamations";
import { Exigence, Formulaire } from "@/components/formulaire/Formulaire";

/** Valeurs tapées, gardées d'une page à l'autre avec la note qu'elles visent. */
type Saisies = Record<string, { note: NoteEtudiantLigne; valeur: string }>;

function erreurDe({ note, valeur }: Saisies[string]): string {
  const lue = lireNote(valeur);
  if (lue === null) return "Note entre 0 et 20, deux décimales au plus.";
  return lue === note.noteBrute ? "Identique à la note actuelle." : "";
}

/** Notes du lot, ou d'un seul étudiant — GET /notes-etudiant?lotId=. */
function NotesACorriger({
  lotId,
  inscriptionId,
  saisies,
  onSaisie,
  disabled,
}: {
  lotId: string;
  inscriptionId?: string;
  saisies: Saisies;
  onSaisie: (note: NoteEtudiantLigne, valeur: string) => void;
  disabled: boolean;
}) {
  const { accessToken } = useAuthStore();
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<NoteEtudiantLigne>("/notes-etudiant", {
    token: accessToken,
    limit: 30,
    params: { lotId, ...(inscriptionId ? { inscriptionId } : {}) },
    enabled: !!accessToken,
  });
  if (status === "loading") return <LoadingState label="Chargement des notes…" />;
  if (status === "error") return <ErrorState message={error} onRetry={refetch} />;
  if (!data?.length) return <EmptyState message="Aucune note à corriger dans ce lot." />;
  return (
    <>
      <ul className="mt-3 divide-y divide-navy/10">
        {data.map((note) => {
          const saisie = saisies[note.id];
          const erreur = saisie ? erreurDe(saisie) : "";
          const champ = `note-${note.id}`;
          return (
            <li key={note.id} className="py-3">
              <div className="flex items-center justify-between gap-4">
                <label htmlFor={champ} className="min-w-0">
                  <span className="block break-words text-sm font-medium text-navy">
                    {note.etudiantPrenom} {note.etudiantNom}
                  </span>
                  <span className="block text-xs text-navy/60">{note.etudiantMatricule ?? "Sans matricule"}</span>
                  <span className="mt-1 block text-sm text-navy/70">
                    {EPREUVE_LABELS[note.epreuveType]} : {formatNombre(note.noteBrute)}
                    <span className="sr-only">. Nouvelle note</span>
                  </span>
                </label>
                <span className="flex flex-shrink-0 items-center gap-2 text-sm text-navy/60">
                  <input
                    id={champ}
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="Nouvelle"
                    value={saisie?.valeur ?? ""}
                    disabled={disabled}
                    aria-invalid={!!erreur}
                    aria-describedby={erreur ? `${champ}-erreur` : undefined}
                    onChange={(e) => onSaisie(note, e.target.value)}
                    className={`w-24 rounded-lg border bg-white px-3 py-2 text-right text-sm text-navy placeholder:text-navy/40 focus:outline-none focus:ring-1 disabled:bg-page ${
                      erreur
                        ? "border-status-red focus:border-status-red focus:ring-status-red"
                        : "border-navy/20 focus:border-navy focus:ring-navy"
                    }`}
                  />
                  / 20
                </span>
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
      {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="note(s)" />}
    </>
  );
}

function FormulaireCorrection({
  lot,
  enseignant,
  reclamation,
  inscriptionId,
}: {
  lot: LotNotesDetail;
  enseignant: boolean;
  reclamation: ReclamationInstruiteDetail | null;
  inscriptionId?: string;
}) {
  const router = useRouter();
  const { submitting, error, run } = useSubmit();
  const [saisies, setSaisies] = useState<Saisies>({});
  const [motif, setMotif] = useState("");
  const [envoyee, setEnvoyee] = useState(false);

  const lignes = Object.values(saisies);
  const invalides = lignes.filter((l) => erreurDe(l));
  const trop = lignes.length > LIGNES_CORRECTION_MAX;
  const occupe = submitting || envoyee;
  const pret = lignes.length > 0 && invalides.length === 0 && !trop && motif.trim() !== "" && !occupe;
  const enCours = !envoyee && (lignes.length > 0 || motif.trim() !== "");

  useEffect(() => {
    if (!enCours) return;
    const prevenir = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", prevenir);
    return () => window.removeEventListener("beforeunload", prevenir);
  }, [enCours]);

  function saisir(note: NoteEtudiantLigne, valeur: string) {
    setSaisies(({ [note.id]: _, ...autres }) =>
      valeur.trim() ? { ...autres, [note.id]: { note, valeur } } : autres,
    );
  }

  async function envoyer(e: FormEvent) {
    e.preventDefault();
    if (!pret) return;
    const demande = await run<CorrectionNotes>("/corrections-notes", "POST", {
      lotId: lot.id,
      motif: motif.trim(),
      ...(reclamation ? { reclamationId: reclamation.id } : {}),
      lignes: lignes.map((l) => ({ noteEtudiantId: l.note.id, nouvelleValeur: lireNote(l.valeur) })),
    });
    if (!demande) return;
    setEnvoyee(true);
    router.push(lienCorrection(demande.id, enseignant));
  }

  return (
    <Formulaire onSubmit={envoyer} aria-busy={occupe}>
      <Exigence
        pour="notes-a-corriger"
        manque={lignes.length === 0 || invalides.length > 0}
        message={
          lignes.length === 0
            ? "Tapez au moins une nouvelle note."
            : "Corrigez les notes signalées en rouge : un nombre de 0 à 20."
        }
      />
      <Exigence
        pour="nombre-de-notes"
        manque={trop}
        message={`Retirez des notes : une demande en compte ${LIGNES_CORRECTION_MAX} au plus.`}
      />
      <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-notes">
        <h2 id="titre-notes" className="text-base font-semibold text-navy">
          Notes publiées
        </h2>
        <p className="mt-1 text-sm text-navy/60">
          Tapez la nouvelle note là où il y a une erreur. Laissez les autres champs vides.
        </p>
        <NotesACorriger
          lotId={lot.id}
          inscriptionId={inscriptionId}
          saisies={saisies}
          onSaisie={saisir}
          disabled={occupe}
        />
      </section>

      <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-demande">
        <h2 id="titre-demande" className="text-base font-semibold text-navy">
          Votre demande
        </h2>
        {lignes.length === 0 ? (
          <p className="mt-1 text-sm text-navy/60">Aucune nouvelle note pour l&rsquo;instant.</p>
        ) : (
          <ul className="mt-2 divide-y divide-navy/10">
            {lignes.map((l) => (
              <li key={l.note.id} className="flex items-center justify-between gap-4 py-2">
                <p className="min-w-0 break-words text-sm text-navy">
                  {l.note.etudiantPrenom} {l.note.etudiantNom}
                  <span className="block text-navy/70">
                    {EPREUVE_LABELS[l.note.epreuveType]} : {formatNombre(l.note.noteBrute)}
                    <span aria-hidden="true"> → </span>
                    <span className="sr-only"> devient </span>
                    {erreurDe(l) ? (
                      <span className="text-status-red">à vérifier</span>
                    ) : (
                      <span className="font-semibold text-navy">{formatNombre(lireNote(l.valeur))} / 20</span>
                    )}
                  </span>
                </p>
                <button
                  type="button"
                  onClick={() => saisir(l.note, "")}
                  disabled={occupe}
                  aria-label={`Retirer la correction de ${l.note.etudiantPrenom} ${l.note.etudiantNom}, ${EPREUVE_LABELS[l.note.epreuveType]}`}
                  className="flex-shrink-0 rounded-lg px-2 py-2 text-sm font-medium text-navy underline underline-offset-2 disabled:opacity-40"
                >
                  Retirer
                </button>
              </li>
            ))}
          </ul>
        )}
        {trop && (
          <p className="mt-2 text-sm text-status-red">
            Une demande porte sur {LIGNES_CORRECTION_MAX} notes au plus. Faites-en plusieurs.
          </p>
        )}
        <div className="mt-4">
          <Field
            label="Motif de la correction"
            htmlFor="motif-correction"
            hint="Lu par le directeur général, qui décide, et conservé dans l'historique des notes."
            required
          >
            <textarea
              id="motif-correction"
              required
              rows={4}
              maxLength={MOTIF_CORRECTION_MAX}
              value={motif}
              disabled={occupe}
              onChange={(e) => setMotif(e.target.value)}
              className={INPUT_CLASS}
            />
          </Field>
        </div>
        {error && <ErrorState message={error} />}
        <button type="submit" disabled={occupe} className={`${PRIMARY_BUTTON_CLASS} mt-4 w-full sm:w-auto`}>
          {occupe ? "Envoi…" : "Envoyer la demande"}
        </button>
      </section>
    </Formulaire>
  );
}

/**
 * Demande de correction d'un lot publié — POST /corrections-notes, par le
 * titulaire du cours (`enseignant`) ou la section. Avec `reclamationId`, elle
 * solde la réclamation une fois approuvée.
 */
export function DemandeCorrection({
  lotId,
  enseignant = false,
  reclamationId,
}: {
  lotId: string;
  enseignant?: boolean;
  reclamationId?: string;
}) {
  const { accessToken } = useAuthStore();
  const lot = useResource<LotNotesDetail>(`/lots-notes/${encodeURIComponent(lotId)}`, accessToken);
  const reclamation = useResource<ReclamationInstruiteDetail>(
    `/reclamations-notes/${encodeURIComponent(reclamationId ?? "")}`,
    accessToken,
    !!reclamationId,
  );
  // Une réclamation sur une seule note désigne l'étudiant : on ne montre que ses notes.
  const noteVisee = reclamation.data?.noteVisee?.noteId;
  const note = useResource<NoteEtudiantLigne>(`/notes-etudiant/${noteVisee}`, accessToken, !!noteVisee);

  const requises = [lot, ...(reclamationId ? [reclamation] : []), ...(noteVisee ? [note] : [])];
  const echec = requises.find((r) => r.status === "error");
  const l = lot.data;
  const r = reclamation.data;

  return (
    <div>
      {reclamationId ? (
        <BackLink href={`${PAGE_RECLAMATIONS}/${reclamationId}`} label="Retour à la réclamation" />
      ) : (
        <BackLink
          href={`${enseignant ? PAGE_LOTS_ENSEIGNANT : PAGE_LOTS}/${lotId}`}
          label="Retour aux notes du cours"
        />
      )}
      <div className="mt-3">
        <PageHeader
          title="Demander une correction"
          description={
            l
              ? `${l.coursTitre} (${l.coursCode}), ${l.classeLibelle}, ${l.anneeLibelle}, ${SESSION_LABELS[l.session].toLowerCase()}`
              : undefined
          }
        />
      </div>

      {echec ? (
        <ErrorState message={echec.error} onRetry={echec.reload} />
      ) : requises.some((x) => !x.data) || !l ? (
        <LoadingState label="Chargement des notes…" />
      ) : l.etapeCourante !== "PUBLIE" ? (
        <EmptyState message="Ces notes ne sont pas encore publiées : elles se corrigent dans le circuit de validation." />
      ) : r && r.statut !== "FONDEE" ? (
        <EmptyState message="Une correction ne peut citer qu'une réclamation déclarée fondée et pas encore corrigée." />
      ) : (
        <>
          {r && (
            <section
              className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6"
              aria-labelledby="titre-reclamation"
            >
              <h2 id="titre-reclamation" className="text-base font-semibold text-navy">
                Réclamation de {r.etudiantPrenom} {r.etudiantNom}
              </h2>
              <p className="mt-2 whitespace-pre-line break-words text-sm text-navy">{r.motif}</p>
              {r.motifDecision && (
                <p className="mt-2 whitespace-pre-line break-words text-sm text-navy/70">
                  Décision de la section : {r.motifDecision}
                </p>
              )}
            </section>
          )}
          <FormulaireCorrection lot={l} enseignant={enseignant} reclamation={r} inscriptionId={note.data?.inscriptionId} />
        </>
      )}
    </div>
  );
}
