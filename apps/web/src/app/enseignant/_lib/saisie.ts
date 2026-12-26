import type { Epreuve } from "@/lib/types/feuille-notes";
import type { SessionNotes, TypeEpreuve } from "@/lib/types/notes-etudiant";
import { EPREUVE_LABELS } from "@/app/etudiant/_lib/notes";

export const ROLES_ESPACE_ENSEIGNANT = ["ENSEIGNANT"];

/** Miroir de NOTE_MAX (apps/api/src/pedagogie/bareme.ts). */
const NOTE_MAX = 20;

/** Note tapée, virgule ou point, deux décimales au plus ; `null` si elle n'est pas entre 0 et 20. */
export function lireNote(saisie: string): number | null {
  const texte = saisie.trim().replace(",", ".");
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(texte)) return null;
  const note = Number(texte);
  return note <= NOTE_MAX ? note : null;
}

/** Types d'épreuve d'une session : le rattrapage forme un lot à part (API, `sessionDuTypeEpreuve`). */
export const TYPES_SESSION: Record<SessionNotes, TypeEpreuve[]> = {
  NORMALE: ["CC", "TP", "EXAMEN"],
  RATTRAPAGE: ["RATTRAPAGE"],
};

/** Épreuves d'une session, numérotées quand plusieurs ont le même type : elles n'ont pas de titre. */
export function epreuvesDeSession(epreuves: Epreuve[], session: SessionNotes) {
  const types = TYPES_SESSION[session];
  const triees = epreuves
    .filter((e) => types.includes(e.type))
    .sort((a, b) => types.indexOf(a.type) - types.indexOf(b.type) || a.createdAt.localeCompare(b.createdAt));
  return triees.map((e) => {
    const memeType = triees.filter((x) => x.type === e.type);
    const numero = memeType.length > 1 ? ` ${memeType.indexOf(e) + 1}` : "";
    return { id: e.id, label: `${EPREUVE_LABELS[e.type]}${numero}` };
  });
}
