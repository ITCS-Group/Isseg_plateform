import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { PrismaService } from '../database/prisma/prisma.service';
import type { AccesLaboratoiresDto } from './dto/laboratoires.dto';
import {
  type Appelant,
  CONFIG_LABORATOIRES,
  type ConfigLaboratoires,
  consulteTout,
  gereTout,
} from './laboratoires.config';

type Lecteur = PrismaService | Prisma.TransactionClient;

/** Création et fiche d'un laboratoire : rôles configurables, jamais le responsable. */
@Injectable()
export class GestionLaboratoiresGuard implements CanActivate {
  constructor(@Inject(CONFIG_LABORATOIRES) private readonly config: ConfigLaboratoires) {}

  canActivate(context: ExecutionContext): boolean {
    const user = context.switchToHttp().getRequest<{ user?: AuthenticatedUser }>().user;
    if (!user?.roles || !gereTout(this.config, user)) {
      throw new ForbiddenException(
        `Accès refusé. Rôle(s) autorisé(s) à gérer les laboratoires : ${this.config.rolesGestion.join(', ')}`,
      );
    }
    return true;
  }
}

/**
 * Droits sur UN laboratoire. Ils dépendent du responsable désigné, donc de la
 * base : chaque service les vérifie, aucune garde de route ne peut le faire.
 */
@Injectable()
export class AccesService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(CONFIG_LABORATOIRES) private readonly config: ConfigLaboratoires,
  ) {}

  /** Laboratoires visibles : tous, ou ceux dont l'appelant est responsable. */
  visibles(user: Appelant): Prisma.LaboratoireWhereInput {
    return consulteTout(this.config, user) ? {} : { responsableId: user.id };
  }

  /** Ce que l'écran peut proposer à l'appelant. */
  async resume(user: Appelant): Promise<AccesLaboratoiresDto> {
    const responsable = await this.prisma.laboratoire.count({ where: { responsableId: user.id }, take: 1 });
    return {
      gestion: gereTout(this.config, user),
      consultation: consulteTout(this.config, user) || responsable > 0,
    };
  }

  peutSaisir(user: Appelant, laboratoire: { responsableId: string | null; actif: boolean }): boolean {
    return laboratoire.actif && this.tient(user, laboratoire);
  }

  async exigerLecture(id: string, user: Appelant): Promise<void> {
    const laboratoire = await this.trouver(this.prisma, id);
    if (!consulteTout(this.config, user) && laboratoire.responsableId !== user.id) this.refuser();
  }

  async exigerSaisie(client: Lecteur, id: string, user: Appelant): Promise<void> {
    const laboratoire = await this.trouver(client, id);
    if (!this.tient(user, laboratoire)) this.refuser();
    if (!laboratoire.actif) throw new UnprocessableEntityException('Laboratoire désactivé : aucune saisie');
  }

  private tient(user: Appelant, laboratoire: { responsableId: string | null }): boolean {
    return gereTout(this.config, user) || laboratoire.responsableId === user.id;
  }

  private async trouver(client: Lecteur, id: string) {
    const laboratoire = await client.laboratoire.findUnique({
      where: { id },
      select: { responsableId: true, actif: true },
    });
    if (!laboratoire) throw new NotFoundException('Laboratoire introuvable');
    return laboratoire;
  }

  private refuser(): never {
    throw new ForbiddenException('Accès réservé au responsable du laboratoire et à la gestion');
  }
}
