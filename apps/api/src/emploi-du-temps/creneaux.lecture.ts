import { Prisma } from '@prisma/client';
import type { CoursPlacableDto, CreneauDto, LocalCreneauDto } from './dto/emploi-du-temps.dto';
import { enHeure } from './horaires';

export const LOCAL_SELECT = {
  id: true,
  code: true,
  libelle: true,
  batiment: true,
} satisfies Prisma.LocalSelect;

export const COURS_PLACABLE_SELECT = {
  id: true,
  cours: {
    select: {
      codeCours: true,
      titre: true,
      enseignantId: true,
      enseignant: {
        select: { personnel: { select: { utilisateur: { select: { nom: true, prenom: true } } } } },
      },
    },
  },
} satisfies Prisma.CoursClasseSelect;

export const CRENEAU_SELECT = {
  id: true,
  semestreId: true,
  jour: true,
  debut: true,
  fin: true,
  version: true,
  local: { select: LOCAL_SELECT },
  coursClasse: {
    select: {
      ...COURS_PLACABLE_SELECT,
      classe: { select: { id: true, codeClasse: true, libelle: true, filiereId: true } },
    },
  },
} satisfies Prisma.CreneauCoursSelect;

export type CoursPlacableRow = Prisma.CoursClasseGetPayload<{ select: typeof COURS_PLACABLE_SELECT }>;
export type CreneauRow = Prisma.CreneauCoursGetPayload<{ select: typeof CRENEAU_SELECT }>;

export function versCours({ id, cours }: CoursPlacableRow): CoursPlacableDto {
  const { nom, prenom } = cours.enseignant.personnel.utilisateur;
  return {
    coursClasseId: id,
    code: cours.codeCours,
    titre: cours.titre,
    enseignantId: cours.enseignantId,
    enseignantNom: nom,
    enseignantPrenom: prenom,
  };
}

/** Champs communs d'un créneau et d'une séance : cours et classe. */
export function versCoursEtClasse(c: CreneauRow): Pick<CreneauDto, 'cours' | 'classe'> {
  const { classe } = c.coursClasse;
  return {
    cours: versCours(c.coursClasse),
    classe: { id: classe.id, code: classe.codeClasse, libelle: classe.libelle },
  };
}

export function versCreneau(c: CreneauRow): CreneauDto {
  return {
    id: c.id,
    semestreId: c.semestreId,
    jour: c.jour,
    heureDebut: enHeure(c.debut),
    heureFin: enHeure(c.fin),
    ...versCoursEtClasse(c),
    local: c.local satisfies LocalCreneauDto | null,
    version: c.version,
  };
}
