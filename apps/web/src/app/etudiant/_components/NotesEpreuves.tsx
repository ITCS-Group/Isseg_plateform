import type { NoteEpreuve } from "@/lib/types/notes-etudiant";
import { EPREUVE_LABELS, formatNote } from "../_lib/notes";

/** Notes d'un cours, une case par épreuve. */
export function NotesEpreuves({ notes }: { notes: NoteEpreuve[] }) {
  if (notes.length === 0) {
    return <p className="mt-3 text-sm text-navy/60">Aucune note enregistrée pour ce cours.</p>;
  }
  return (
    <dl className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
      {notes.map((n, i) => (
        <div key={`${n.epreuveType}-${i}`} className="min-w-0 rounded-xl bg-page px-3 py-2">
          <dt className="truncate text-xs text-navy/60">{EPREUVE_LABELS[n.epreuveType]}</dt>
          <dd className="text-lg font-semibold text-navy">{formatNote(n.note)}</dd>
        </div>
      ))}
    </dl>
  );
}
