"use client";

import { useAuthStore } from "@/lib/auth";
import type { EtudiantDepot, LotNotes, NoteEtudiantLigne } from "@/lib/types/lots-notes";
import type { NoteEpreuve } from "@/lib/types/notes-etudiant";
import { usePaginatedFetch } from "@/lib/usePaginatedFetch";
import { formatDate } from "@/app/admin/referentiels/_lib/referentiels";
import { EmptyState, ErrorState, LoadingState } from "@/app/bibliotheque/_components/FetchStates";
import { PaginationBar } from "@/app/bibliotheque/_components/PaginationBar";
import { EPREUVE_LABELS, formatNote } from "@/app/etudiant/_lib/notes";
import { litNotesAvantPublication } from "../_lib/lots-notes";

interface Etudiant {
  id: string;
  nom: string;
  prenom: string;
  matricule: string | null;
  notes: NoteEpreuve[];
  /** Absent avant la publication ; nul si l'étudiant n'a pas encore consulté ses notes. */
  consulteLe?: string | null;
}

export function ListeEtudiants({ etudiants }: { etudiants: Etudiant[] }) {
  return (
    <ul className="mt-3 divide-y divide-navy/10">
      {etudiants.map((e) => (
        <li key={e.id} className="flex flex-col gap-1 py-3 sm:flex-row sm:items-start sm:justify-between sm:gap-6">
          <div className="min-w-0">
            <p className="break-words text-sm font-medium text-navy">
              {e.prenom} {e.nom}
            </p>
            <p className="text-xs text-navy/60">
              {e.matricule ?? "Sans matricule"}
              {e.consulteLe !== undefined &&
                (e.consulteLe ? `, notes consultées le ${formatDate(e.consulteLe)}` : ", notes pas encore consultées")}
            </p>
          </div>
          <ul className="flex-shrink-0 text-sm text-navy sm:text-right">
            {e.notes.map((n, i) => (
              <li key={i}>
                <span className="text-navy/60">{EPREUVE_LABELS[n.epreuveType]} : </span>
                {formatNote(n.note)}
              </li>
            ))}
          </ul>
        </li>
      ))}
    </ul>
  );
}

/** Regroupe les notes par étudiant ; l'API les renvoie déjà dans cet ordre. */
function parEtudiant(lignes: NoteEtudiantLigne[]): Etudiant[] {
  const etudiants = new Map<string, Etudiant>();
  for (const l of lignes) {
    const e = etudiants.get(l.inscriptionId) ?? {
      id: l.inscriptionId,
      nom: l.etudiantNom,
      prenom: l.etudiantPrenom,
      matricule: l.etudiantMatricule,
      notes: [],
    };
    e.notes.push({ epreuveType: l.epreuveType, note: l.noteBrute });
    etudiants.set(l.inscriptionId, e);
  }
  return Array.from(etudiants.values());
}

/** Avant publication — GET /notes-etudiant?lotId=, une ligne par note. */
function NotesEnCours({ lotId }: { lotId: string }) {
  const { accessToken } = useAuthStore();
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<NoteEtudiantLigne>("/notes-etudiant", {
    token: accessToken,
    limit: 50,
    params: { lotId },
    enabled: !!accessToken,
  });
  if (status === "loading") return <LoadingState label="Chargement des notes…" />;
  if (status === "error") return <ErrorState message={error} onRetry={refetch} />;
  if (!data?.length) return <EmptyState message="Aucune note dans ce lot." />;
  return (
    <>
      <ListeEtudiants etudiants={parEtudiant(data)} />
      {meta && meta.totalPages > 1 && (
        <p className="text-xs text-navy/60">
          Les notes d&rsquo;un même étudiant peuvent se partager entre deux pages.
        </p>
      )}
      {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="note(s)" />}
    </>
  );
}

/** Après publication — GET /lots-notes/:id/depot, une ligne par étudiant. */
function NotesPubliees({ lotId }: { lotId: string }) {
  const { accessToken } = useAuthStore();
  const { data, meta, status, error, setPage, refetch } = usePaginatedFetch<EtudiantDepot>(
    `/lots-notes/${lotId}/depot`,
    { token: accessToken, limit: 20, enabled: !!accessToken },
  );
  if (status === "loading") return <LoadingState label="Chargement des notes…" />;
  if (status === "error") return <ErrorState message={error} onRetry={refetch} />;
  if (!data?.length) return <EmptyState message="Aucun étudiant noté dans ce lot." />;
  return (
    <>
      <ListeEtudiants etudiants={data.map((e) => ({ ...e, id: e.etudiantId }))} />
      {meta && <PaginationBar meta={meta} onPageChange={setPage} itemLabel="étudiant(s)" />}
    </>
  );
}

/**
 * Notes du lot. L'API ne les ouvre à la direction générale qu'une fois
 * publiées : elle en est prévenue plutôt que d'essuyer un refus.
 */
export function NotesDuLot({ lot, enseignant }: { lot: LotNotes; enseignant: boolean }) {
  const roles = useAuthStore((s) => s.user?.roles ?? []);
  const publie = lot.etapeCourante === "PUBLIE";

  return (
    <section className="mt-4 rounded-2xl border border-navy/10 bg-white p-4 md:p-6" aria-labelledby="titre-notes">
      <h2 id="titre-notes" className="text-base font-semibold text-navy">
        Notes
      </h2>
      {publie ? (
        <NotesPubliees lotId={lot.id} />
      ) : enseignant || litNotesAvantPublication(roles) ? (
        <NotesEnCours lotId={lot.id} />
      ) : (
        <p className="mt-1 text-sm text-navy/60">
          Votre rôle n&rsquo;ouvre les notes qu&rsquo;après leur publication. L&rsquo;historique des validations et la
          présentation aux étudiants sont consultables ci-dessous.
        </p>
      )}
    </section>
  );
}
