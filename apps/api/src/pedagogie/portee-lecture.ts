import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { aUnRoleAPerimetre, PerimetreService } from '../academic/perimetre/perimetre.service';
import type { PrismaService } from '../database/prisma/prisma.service';

/**
 * Portée de lecture pédagogique d'un appelant (cours-classes, notes, lots de
 * notes), qui combine deux restrictions :
 *
 * - le **périmètre académique** (chantier B-03) des rôles CHEF_DEPARTEMENT,
 *   CHEF_SECTION et SECRETAIRE_DEPARTEMENT : filières de leur département ou
 *   de leurs sections, calculées par `PerimetreService` ;
 * - la restriction **enseignant** existante : un ENSEIGNANT ne voit que ses
 *   propres cours.
 *
 * Valeurs :
 * - `tous` : l'appelant détient un rôle sans restriction de la route ;
 * - `enseignant` : aucun rôle à périmètre ; seule la restriction enseignant
 *   s'applique (`enseignantId` nul : aucun cours, compte sans fiche
 *   `Enseignant`, ou rôle sans restriction propre — refus par défaut) ;
 * - `perimetre` : au moins un rôle à périmètre ; l'appelant voit l'union des
 *   cours des filières de son périmètre et, s'il est aussi ENSEIGNANT, de ses
 *   propres cours.
 */
export type PorteeLecture =
  | { type: 'tous' }
  | { type: 'enseignant'; enseignantId: string | null }
  | { type: 'perimetre'; filiereIds: string[]; enseignantId: string | null };

export async function resoudrePorteeLecture(
  perimetres: PerimetreService,
  prisma: PrismaService,
  user: Pick<AuthenticatedUser, 'id' | 'roles'>,
  rolesSansRestriction: readonly string[],
): Promise<PorteeLecture> {
  const perimetre = await perimetres.pour(user, rolesSansRestriction);
  if (perimetre === null) return { type: 'tous' };

  let enseignantId: string | null = null;
  if (user.roles.includes('ENSEIGNANT')) {
    const enseignant = await prisma.enseignant.findFirst({
      where: { personnel: { userId: user.id } },
      select: { id: true },
    });
    enseignantId = enseignant?.id ?? null;
  }

  if (!aUnRoleAPerimetre(user.roles)) return { type: 'enseignant', enseignantId };
  return { type: 'perimetre', filiereIds: perimetre.filiereIds, enseignantId };
}
