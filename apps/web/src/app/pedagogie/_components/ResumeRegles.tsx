import { DetailItem } from "@/app/bibliotheque/_components/ui";
import type { ReglesCalculBody } from "@/lib/types/regles-calcul";
import { ARRONDIS, nombre, NOTES_MANQUANTES, RATTRAPAGES } from "../_lib/regles-calcul";

/** Règles de calcul en lecture, sur la fiche et à la relecture. */
export function ResumeRegles({ regles: r }: { regles: ReglesCalculBody }) {
  const total = r.poidsCC + r.poidsTP + r.poidsExamen;
  const part = (poids: number) =>
    poids === 0 ? "ne compte pas" : `${nombre(poids)} (${Math.round((poids / total) * 100)} %)`;
  return (
    <dl className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
      <DetailItem label="Contrôles continus">{part(r.poidsCC)}</DetailItem>
      <DetailItem label="Travaux pratiques">{part(r.poidsTP)}</DetailItem>
      <DetailItem label="Examens">{part(r.poidsExamen)}</DetailItem>
      <DetailItem label="Cours validé à partir de">{nombre(r.seuilValidationCours)}</DetailItem>
      <DetailItem label="Note manquante">{NOTES_MANQUANTES[r.noteManquante]}</DetailItem>
      <DetailItem label="Rattrapage">{RATTRAPAGES[r.regleRattrapage]}</DetailItem>
      <DetailItem label="Arrondi">
        {ARRONDIS[r.modeArrondi]}, {r.decimalesArrondi} chiffre(s) après la virgule
      </DetailItem>
      <DetailItem label="Mentions">
        {r.mentions.length === 0
          ? "Aucune"
          : r.mentions.map((m) => `${m.libelle} à partir de ${nombre(m.seuil)}`).join(", ")}
      </DetailItem>
    </dl>
  );
}
