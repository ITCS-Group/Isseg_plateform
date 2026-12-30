/**
 * Calculs de l'emploi du temps, sans accès à la base. Les dates circulent en
 * « AAAA-MM-JJ » et se calculent en UTC (heure de Conakry toute l'année) ; les
 * heures sont des minutes depuis minuit, affichées « HH:MM ».
 */
export const FORME_DATE = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
export const FORME_HEURE = /^([01]\d|2[0-3]):[0-5]\d$/;

const JOUR_MS = 86_400_000;
const NOMS_JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];

/** « 08:30 » → 510. La forme est contrôlée par le DTO. */
export function enMinutes(heure: string): number {
  const [h, m] = heure.split(':').map(Number);
  return h * 60 + m;
}

export function enHeure(minutes: number): string {
  const deux = (n: number) => String(n).padStart(2, '0');
  return `${deux(Math.floor(minutes / 60))}:${deux(minutes % 60)}`;
}

export const versDate = (iso: string): Date => new Date(`${iso}T00:00:00.000Z`);
export const versIso = (date: Date): string => date.toISOString().slice(0, 10);

/** Faux pour une date qui n'existe pas (2027-02-30). */
export function dateExiste(iso: string): boolean {
  if (!FORME_DATE.test(iso)) return false;
  return versIso(versDate(iso)) === iso;
}

/** 1 = lundi … 7 = dimanche. */
export function jourIso(iso: string): number {
  return versDate(iso).getUTCDay() || 7;
}

export const nomJour = (jour: number): string => NOMS_JOURS[jour - 1];

/** AAAA-MM-JJ → jj/mm/aaaa. */
export function dateFr(iso: string): string {
  const [a, m, j] = iso.split('-');
  return `${j}/${m}/${a}`;
}

export function ecartJours(du: string, au: string): number {
  return Math.round((versDate(au).getTime() - versDate(du).getTime()) / JOUR_MS);
}

export interface Plage {
  debut: number;
  fin: number;
}

/** Dates d'un jour de la semaine entre deux dates, bornes comprises. */
export function datesDuJour(jour: number, du: string, au: string): string[] {
  const dates: string[] = [];
  const decalage = (jour - jourIso(du) + 7) % 7;
  const fin = versDate(au).getTime();
  for (let t = versDate(du).getTime() + decalage * JOUR_MS; t <= fin; t += 7 * JOUR_MS) {
    dates.push(versIso(new Date(t)));
  }
  return dates;
}

export type StatutSeance = 'PREVUE' | 'ANNULEE' | 'DEPLACEE' | 'REPORT';

export interface CreneauADevelopper<L> extends Plage {
  jour: number;
  local: L;
  semestre: { dateDebut: Date; dateFin: Date };
  exceptions: ExceptionADevelopper<L>[];
}

export interface ExceptionADevelopper<L> {
  dateOrigine: Date;
  type: 'ANNULEE' | 'DEPLACEE';
  motif: string;
  nouvelleDate: Date | null;
  nouveauDebut: number | null;
  nouvelleFin: number | null;
  local: L;
}

export interface Place extends Plage {
  date: string;
}

export interface Seance<L> extends Place {
  statut: StatutSeance;
  local: L;
  motif: string | null;
  /** DEPLACEE : où la séance a lieu ; REPORT : où elle était prévue. */
  autre: Place | null;
}

const max = (a: string, b: string) => (a > b ? a : b);
const min = (a: string, b: string) => (a < b ? a : b);

/**
 * Séances d'un créneau entre deux dates. Une séance déplacée donne deux
 * entrées : `DEPLACEE` à sa place d'origine (elle n'y a pas lieu) et `REPORT`
 * à la nouvelle, chacune seulement si elle tombe dans la période.
 */
export function developper<L>(creneau: CreneauADevelopper<L>, du: string, au: string): Seance<L>[] {
  const debut = max(du, versIso(creneau.semestre.dateDebut));
  const fin = min(au, versIso(creneau.semestre.dateFin));
  if (debut > fin) return [];

  const parDate = new Map(creneau.exceptions.map((e) => [versIso(e.dateOrigine), e]));
  const seances: Seance<L>[] = datesDuJour(creneau.jour, debut, fin).map((date) => {
    const exception = parDate.get(date);
    const place = { date, debut: creneau.debut, fin: creneau.fin, local: creneau.local };
    if (!exception) return { ...place, statut: 'PREVUE', motif: null, autre: null };
    return { ...place, statut: exception.type, motif: exception.motif, autre: placeDuReport(exception) };
  });

  for (const exception of creneau.exceptions) {
    const report = placeDuReport(exception);
    if (!report || report.date < du || report.date > au) continue;
    seances.push({
      ...report,
      statut: 'REPORT',
      local: exception.local,
      motif: exception.motif,
      autre: { date: versIso(exception.dateOrigine), debut: creneau.debut, fin: creneau.fin },
    });
  }
  return seances;
}

function placeDuReport<L>(e: ExceptionADevelopper<L>): Place | null {
  if (e.nouvelleDate === null || e.nouveauDebut === null || e.nouvelleFin === null) return null;
  return { date: versIso(e.nouvelleDate), debut: e.nouveauDebut, fin: e.nouvelleFin };
}
