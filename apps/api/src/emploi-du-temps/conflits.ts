import { ConflictException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { dateFr, enHeure, jourIso, nomJour, type Plage, versDate, versIso } from './horaires';

/**
 * Conflits de l'emploi du temps : un même local, un même enseignant ou une
 * même classe pris deux fois à la même heure. À appeler sous verrou de la
 * ligne du semestre : le résultat reste vrai jusqu'au commit.
 */

/** Ce qu'une séance occupe. */
export interface Occupation {
  classeId: string;
  enseignantId: string;
  localId: string | null;
}

const COURS_SELECT = {
  classe: { select: { id: true, codeClasse: true } },
  cours: { select: { titre: true, enseignantId: true } },
} satisfies Prisma.CoursClasseSelect;

type CoursOccupant = Prisma.CoursClasseGetPayload<{ select: typeof COURS_SELECT }>;

/** Restriction SQL aux créneaux qui partagent la classe ou l'enseignant. */
const memesPersonnes = (o: Occupation): Prisma.CoursClasseWhereInput => ({
  OR: [{ classeId: o.classeId }, { cours: { enseignantId: o.enseignantId } }],
});

function motifs(o: Occupation, cours: CoursOccupant, local: { id: string; code: string } | null): string[] {
  const liste: string[] = [];
  if (o.localId && local?.id === o.localId) liste.push(`la salle ${local.code} est déjà prise`);
  if (cours.cours.enseignantId === o.enseignantId) liste.push("l'enseignant a déjà cours");
  if (cours.classe.id === o.classeId) liste.push('la classe a déjà cours');
  return liste;
}

function refuser(liste: string[], quand: string, plage: Plage, cours: CoursOccupant): never {
  throw new ConflictException(
    `Conflit : ${liste.join(', ')} ${quand} de ${enHeure(plage.debut)} à ${enHeure(plage.fin)} ` +
      `(${cours.cours.titre}, ${cours.classe.codeClasse}).`,
  );
}

/** Place dans la semaine type, contre les autres créneaux et les séances reportées ce jour-là. */
export async function verifierCreneau(
  tx: Prisma.TransactionClient,
  semestreId: string,
  place: Plage & { jour: number },
  occupation: Occupation,
  creneauId: string | null,
): Promise<void> {
  const autre = creneauId ? { id: { not: creneauId } } : {};
  const memeLocal = occupation.localId ? [{ localId: occupation.localId }] : [];

  const creneau = await tx.creneauCours.findFirst({
    where: {
      ...autre,
      semestreId,
      jour: place.jour,
      debut: { lt: place.fin },
      fin: { gt: place.debut },
      OR: [{ coursClasse: memesPersonnes(occupation) }, ...memeLocal],
    },
    select: {
      debut: true,
      fin: true,
      local: { select: { id: true, code: true } },
      coursClasse: { select: COURS_SELECT },
    },
    orderBy: { debut: 'asc' },
  });
  if (creneau) {
    refuser(
      motifs(occupation, creneau.coursClasse, creneau.local),
      `le ${nomJour(place.jour)}`,
      creneau,
      creneau.coursClasse,
    );
  }

  // Séances d'autres créneaux reportées un même jour de semaine, sauf aux
  // dates où ce créneau n'a lui-même pas lieu à sa place.
  const [reports, absences] = await Promise.all([
    tx.exceptionSeance.findMany({
      where: {
        type: 'DEPLACEE',
        nouveauDebut: { lt: place.fin },
        nouvelleFin: { gt: place.debut },
        creneau: { ...autre, semestreId },
        OR: [{ creneau: { coursClasse: memesPersonnes(occupation) } }, ...memeLocal],
      },
      select: REPORT_SELECT,
      orderBy: { nouvelleDate: 'asc' },
    }),
    creneauId
      ? tx.exceptionSeance.findMany({ where: { creneauId }, select: { dateOrigine: true } })
      : Promise.resolve([]),
  ]);
  const datesLibres = new Set(absences.map((e) => versIso(e.dateOrigine)));
  for (const report of reports) {
    const date = versIso(report.nouvelleDate as Date);
    if (jourIso(date) !== place.jour || datesLibres.has(date)) continue;
    refuserReport(occupation, report, date);
  }
}

const REPORT_SELECT = {
  nouvelleDate: true,
  nouveauDebut: true,
  nouvelleFin: true,
  local: { select: { id: true, code: true } },
  creneau: { select: { coursClasse: { select: COURS_SELECT } } },
} satisfies Prisma.ExceptionSeanceSelect;

type ReportRow = Prisma.ExceptionSeanceGetPayload<{ select: typeof REPORT_SELECT }>;

function refuserReport(occupation: Occupation, report: ReportRow, date: string): never {
  refuser(
    motifs(occupation, report.creneau.coursClasse, report.local),
    `le ${dateFr(date)}`,
    { debut: report.nouveauDebut as number, fin: report.nouvelleFin as number },
    report.creneau.coursClasse,
  );
}

/**
 * Place d'une séance précise (`origine` : créneau et date prévue de cette
 * séance), contre tout ce qui a lieu à cette date.
 */
export async function verifierSeance(
  tx: Prisma.TransactionClient,
  semestreId: string,
  place: Plage & { date: string },
  occupation: Occupation,
  origine: { creneauId: string; date: string },
): Promise<void> {
  const memeLocal = occupation.localId ? [{ localId: occupation.localId }] : [];
  const date = versDate(place.date);

  const creneaux = await tx.creneauCours.findMany({
    where: {
      semestreId,
      jour: jourIso(place.date),
      debut: { lt: place.fin },
      fin: { gt: place.debut },
      // Séance annulée ou déplacée ce jour-là : la place est libre.
      exceptions: { none: { dateOrigine: date } },
      OR: [{ coursClasse: memesPersonnes(occupation) }, ...memeLocal],
    },
    select: {
      id: true,
      debut: true,
      fin: true,
      local: { select: { id: true, code: true } },
      coursClasse: { select: COURS_SELECT },
    },
    orderBy: { debut: 'asc' },
  });
  for (const c of creneaux) {
    // La séance elle-même, déplacée à une autre heure du même jour.
    if (c.id === origine.creneauId && place.date === origine.date) continue;
    refuser(motifs(occupation, c.coursClasse, c.local), `le ${dateFr(place.date)}`, c, c.coursClasse);
  }

  const report = await tx.exceptionSeance.findFirst({
    where: {
      type: 'DEPLACEE',
      nouvelleDate: date,
      nouveauDebut: { lt: place.fin },
      nouvelleFin: { gt: place.debut },
      creneau: { semestreId },
      NOT: { creneauId: origine.creneauId, dateOrigine: versDate(origine.date) },
      OR: [{ creneau: { coursClasse: memesPersonnes(occupation) } }, ...memeLocal],
    },
    select: REPORT_SELECT,
  });
  if (report) refuserReport(occupation, report, place.date);
}
