import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { ActionProjetActe, CategorieNotification, Prisma, StatutProjetActe } from '@prisma/client';
import { createHash } from 'crypto';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { CourrierService } from '../courrier.service';
import { CONFIG_PROJETS_ACTES, type ConfigProjetsActes } from './projets-actes.config';
import {
  AbandonnerProjetActeDto,
  CreerModeleActeDto,
  CreerProjetActeDto,
  DeciderProjetActeDto,
  ListModelesActesQueryDto,
  ListProjetsActesQueryDto,
  ModeleActeDto,
  ModifierModeleActeDto,
  PaginatedModelesActesResponseDto,
  PaginatedProjetsActesResponseDto,
  ProjetActeDetailDto,
  ProjetActeDto,
  ReviserProjetActeDto,
  RevisionProjetActeDto,
  SoumettreProjetActeDto,
} from './projets-actes.dto';

type Appelant = Pick<AuthenticatedUser, 'id' | 'roles'>;
type Tx = Prisma.TransactionClient;

/** Mêmes délais que les autres transactions qui numérotent (B-06, #97). */
const OPTIONS_TX = { timeout: 10_000, maxWait: 5_000 };

/** Champ du modèle remplacé par l'objet du projet à la création. */
const CHAMP_OBJET = '{{objet}}';

const MESSAGE_PROJET_INTROUVABLE = 'Projet d’acte introuvable';
const MESSAGE_MODELE_INTROUVABLE = 'Modèle d’acte introuvable';
const MESSAGE_VERSION = 'Le projet a été modifié entre-temps : relire puis recommencer';

/** Statuts où le texte se modifie et d'où le projet se soumet. */
const STATUTS_EN_REDACTION: readonly StatutProjetActe[] = [
  StatutProjetActe.BROUILLON,
  StatutProjetActe.RENVOYE,
];
/** Statuts d'où un projet s'abandonne : tout sauf signé ou déjà abandonné. */
const STATUTS_ABANDONNABLES: readonly StatutProjetActe[] = [...STATUTS_EN_REDACTION, StatutProjetActe.SOUMIS];

const MODELE_SELECT = {
  id: true,
  code: true,
  rubrique: true,
  libelle: true,
  corps: true,
  actif: true,
  creeParId: true,
  version: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.ModeleActeSelect;

const PROJET_SELECT = {
  id: true,
  rubrique: true,
  objet: true,
  statut: true,
  modeleId: true,
  redacteurId: true,
  revisionCourante: true,
  soumisLe: true,
  motifRenvoi: true,
  signeParId: true,
  signeLe: true,
  empreinteSignee: true,
  courrierId: true,
  abandonneLe: true,
  motifAbandon: true,
  version: true,
  createdAt: true,
  updatedAt: true,
  courrier: { select: { numero: true } },
} satisfies Prisma.ProjetActeSelect;

type LigneProjet = Prisma.ProjetActeGetPayload<{ select: typeof PROJET_SELECT }>;

/** Empreinte SHA-256 du texte d'une révision (rubrique, objet, corps). */
export function empreinteRevision(texte: { rubrique: string; objet: string; corps: string }): string {
  return createHash('sha256')
    .update(JSON.stringify({ rubrique: texte.rubrique, objet: texte.objet, corps: texte.corps }), 'utf8')
    .digest('hex');
}

/** Date du jour à minuit UTC (colonne `date`, Conakry à UTC+0). */
function aujourdhui(): Date {
  return new Date(`${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`);
}

/**
 * Projets d'actes du Secrétariat central (chantier C-03).
 *
 * - **rédaction** à partir d'un modèle tenu par le service, ou libre ; chaque
 *   modification crée une **révision**, toutes conservées avec leur empreinte ;
 * - **soumission** à l'autorité, qui **signe** la révision qu'elle a lue ou
 *   **renvoie** le projet avec un motif ; un compte qui a rédigé une révision
 *   du projet ne le signe pas ;
 * - **aucun numéro avant la signature** : la signature enregistre l'acte au
 *   registre des actes (C-01, numérotation B-06) dans la même transaction ;
 * - pas de signature électronique en première version : la trace est le
 *   signataire, l'horodatage, la révision signée et son empreinte.
 */
@Injectable()
export class ProjetsActesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly courrier: CourrierService,
    @Inject(CONFIG_PROJETS_ACTES) private readonly config: ConfigProjetsActes,
  ) {}

  rolesRedaction(): readonly string[] {
    return this.config.rolesRedaction;
  }

  rolesSignature(): readonly string[] {
    return this.config.rolesSignature;
  }

  rolesLecture(): readonly string[] {
    return [...new Set([...this.config.rolesRedaction, ...this.config.rolesSignature])];
  }

  // ── Modèles ──────────────────────────────────────────────────────────────

  async listerModeles(query: ListModelesActesQueryDto): Promise<PaginatedModelesActesResponseDto> {
    const where: Prisma.ModeleActeWhereInput = {
      ...(query.rubrique ? { rubrique: query.rubrique } : {}),
      ...(query.actif !== undefined ? { actif: query.actif } : {}),
    };
    const { page, limit } = query;
    const [data, total] = await Promise.all([
      this.prisma.modeleActe.findMany({
        where,
        select: MODELE_SELECT,
        orderBy: [{ rubrique: 'asc' }, { libelle: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.modeleActe.count({ where }),
    ]);
    return { data, meta: { total, page, limit, totalPages: Math.ceil(total / limit) } };
  }

  async creerModele(dto: CreerModeleActeDto, user: Appelant): Promise<ModeleActeDto> {
    this.courrier.verifierRubrique(dto.rubrique);
    return this.prisma.$transaction(async (tx) => {
      const existant = await tx.modeleActe.findUnique({ where: { code: dto.code }, select: { id: true } });
      if (existant) throw new ConflictException(`Un modèle porte déjà le code ${dto.code}`);
      const modele = await tx.modeleActe.create({
        data: { ...dto, creeParId: user.id },
        select: MODELE_SELECT,
      });
      await this.audit.record(tx, {
        action: 'CREATE',
        entity: 'ModeleActe',
        entityId: modele.id,
        actorId: user.id,
        details: { code: modele.code, rubrique: modele.rubrique },
      });
      return modele;
    });
  }

  async modifierModele(id: string, dto: ModifierModeleActeDto, user: Appelant): Promise<ModeleActeDto> {
    if (dto.rubrique !== undefined) this.courrier.verifierRubrique(dto.rubrique);
    return this.prisma.$transaction(async (tx) => {
      const actuel = await tx.modeleActe.findUnique({ where: { id }, select: MODELE_SELECT });
      if (!actuel) throw new NotFoundException(MESSAGE_MODELE_INTROUVABLE);
      if (actuel.version !== dto.version) {
        throw new ConflictException('Le modèle a été modifié entre-temps : relire puis recommencer');
      }
      const champs = (['rubrique', 'libelle', 'corps', 'actif'] as const).filter(
        (champ) => dto[champ] !== undefined && dto[champ] !== actuel[champ],
      );
      if (champs.length === 0)
        throw new BadRequestException('Aucune modification par rapport au modèle actuel');
      const data: Prisma.ModeleActeUpdateManyMutationInput = { version: { increment: 1 } };
      for (const champ of champs) Object.assign(data, { [champ]: dto[champ] });
      const { count } = await tx.modeleActe.updateMany({ where: { id, version: dto.version }, data });
      if (count !== 1)
        throw new ConflictException('Le modèle a été modifié entre-temps : relire puis recommencer');
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'ModeleActe',
        entityId: id,
        actorId: user.id,
        details: { champs },
      });
      return tx.modeleActe.findUniqueOrThrow({ where: { id }, select: MODELE_SELECT });
    });
  }

  // ── Rédaction ────────────────────────────────────────────────────────────

  async creer(dto: CreerProjetActeDto, user: Appelant): Promise<ProjetActeDetailDto> {
    const texte = await this.texteInitial(dto);
    this.courrier.verifierRubrique(texte.rubrique);

    const id = await this.prisma.$transaction(async (tx) => {
      const projet = await tx.projetActe.create({
        data: {
          rubrique: texte.rubrique,
          objet: dto.objet,
          modeleId: dto.modeleId ?? null,
          redacteurId: user.id,
        },
        select: { id: true },
      });
      await tx.revisionProjetActe.create({
        data: {
          projetId: projet.id,
          numero: 1,
          rubrique: texte.rubrique,
          objet: dto.objet,
          corps: texte.corps,
          sha256: empreinteRevision({ ...texte, objet: dto.objet }),
          auteurId: user.id,
        },
      });
      await this.tracer(
        tx,
        projet.id,
        ActionProjetActe.CREATION,
        null,
        StatutProjetActe.BROUILLON,
        1,
        null,
        user,
      );
      await this.audit.record(tx, {
        action: 'CREATE',
        entity: 'ProjetActe',
        entityId: projet.id,
        actorId: user.id,
        details: { rubrique: texte.rubrique, modeleId: dto.modeleId ?? null },
      });
      return projet.id;
    });
    return this.detail(id);
  }

  /** Nouvelle révision : seuls les champs fournis changent, la précédente reste consultable. */
  async reviser(id: string, dto: ReviserProjetActeDto, user: Appelant): Promise<ProjetActeDetailDto> {
    if (dto.rubrique !== undefined) this.courrier.verifierRubrique(dto.rubrique);

    await this.prisma.$transaction(async (tx) => {
      const projet = await this.charger(tx, id, dto.version);
      this.exigerStatut(projet, STATUTS_EN_REDACTION, 'modifié');
      const courante = await tx.revisionProjetActe.findUniqueOrThrow({
        where: { projetId_numero: { projetId: id, numero: projet.revisionCourante } },
        select: { rubrique: true, objet: true, corps: true },
      });
      const texte = {
        rubrique: dto.rubrique ?? courante.rubrique,
        objet: dto.objet ?? courante.objet,
        corps: dto.corps ?? courante.corps,
      };
      const champs = (['rubrique', 'objet', 'corps'] as const).filter(
        (champ) => texte[champ] !== courante[champ],
      );
      if (champs.length === 0) {
        throw new BadRequestException('Aucune modification par rapport à la révision courante');
      }
      const numero = projet.revisionCourante + 1;
      await this.mettreAJour(tx, projet, {
        rubrique: texte.rubrique,
        objet: texte.objet,
        revisionCourante: numero,
      });
      await tx.revisionProjetActe.create({
        data: { projetId: id, numero, ...texte, sha256: empreinteRevision(texte), auteurId: user.id },
      });
      await this.tracer(tx, id, ActionProjetActe.REVISION, projet.statut, projet.statut, numero, null, user);
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'ProjetActe',
        entityId: id,
        actorId: user.id,
        details: { operation: 'revision', revision: numero, champs },
      });
    }, OPTIONS_TX);
    return this.detail(id);
  }

  async soumettre(id: string, dto: SoumettreProjetActeDto, user: Appelant): Promise<ProjetActeDto> {
    const projet = await this.prisma.$transaction(async (tx) => {
      const actuel = await this.charger(tx, id, dto.version);
      this.exigerStatut(actuel, STATUTS_EN_REDACTION, 'soumis');
      const apres = await this.mettreAJour(tx, actuel, {
        statut: StatutProjetActe.SOUMIS,
        soumisLe: new Date(),
        motifRenvoi: null,
      });
      await this.tracer(
        tx,
        id,
        ActionProjetActe.SOUMISSION,
        actuel.statut,
        StatutProjetActe.SOUMIS,
        actuel.revisionCourante,
        null,
        user,
      );
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'ProjetActe',
        entityId: id,
        actorId: user.id,
        details: { operation: 'soumission', revision: actuel.revisionCourante },
      });
      const redacteurs = await this.redacteurs(tx, apres);
      const signataires = await this.comptesDesRoles(tx, this.config.rolesSignature);
      await this.notifier(
        tx,
        apres,
        signataires.filter((compte) => !redacteurs.has(compte)),
        user.id,
        'À signer : projet d’acte',
      );
      return apres;
    }, OPTIONS_TX);
    return this.versDto(projet);
  }

  async abandonner(id: string, dto: AbandonnerProjetActeDto, user: Appelant): Promise<ProjetActeDto> {
    const projet = await this.prisma.$transaction(async (tx) => {
      const actuel = await this.charger(tx, id, dto.version);
      this.exigerStatut(actuel, STATUTS_ABANDONNABLES, 'abandonné');
      const apres = await this.mettreAJour(tx, actuel, {
        statut: StatutProjetActe.ABANDONNE,
        abandonneLe: new Date(),
        abandonneParId: user.id,
        motifAbandon: dto.motif,
      });
      await this.tracer(
        tx,
        id,
        ActionProjetActe.ABANDON,
        actuel.statut,
        StatutProjetActe.ABANDONNE,
        actuel.revisionCourante,
        dto.motif,
        user,
      );
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'ProjetActe',
        entityId: id,
        actorId: user.id,
        details: { operation: 'abandon', statutAvant: actuel.statut },
      });
      // Un projet retiré alors qu'il attendait la signature : l'autorité est prévenue.
      if (actuel.statut === StatutProjetActe.SOUMIS) {
        const signataires = await this.comptesDesRoles(tx, this.config.rolesSignature);
        await this.notifier(tx, apres, signataires, user.id, 'Projet d’acte retiré', dto.motif);
      }
      return apres;
    }, OPTIONS_TX);
    return this.versDto(projet);
  }

  // ── Décision de l'autorité ───────────────────────────────────────────────

  /**
   * Signature ou renvoi d'un projet soumis. La signature porte sur la révision
   * lue (`revision`), qui doit être la courante ; elle enregistre l'acte au
   * registre des actes, qui lui attribue son numéro, dans la même transaction :
   * sans registre ACTES_DG actif, rien n'est signé et aucun numéro n'est
   * consommé (409).
   */
  async decider(id: string, dto: DeciderProjetActeDto, user: Appelant): Promise<ProjetActeDto> {
    const projet = await this.prisma.$transaction(async (tx) => {
      const actuel = await this.charger(tx, id, dto.version);
      this.exigerStatut(actuel, [StatutProjetActe.SOUMIS], 'signé ou renvoyé');
      if (dto.revision !== actuel.revisionCourante) {
        throw new ConflictException(
          `La révision ${dto.revision} n’est pas la révision soumise (${actuel.revisionCourante}) : relire le projet`,
        );
      }
      const redacteurs = await this.redacteurs(tx, actuel);
      if (redacteurs.has(user.id)) {
        throw new ForbiddenException('Un compte qui a rédigé ce projet ne peut pas le signer ni le renvoyer');
      }

      if (dto.decision === 'RENVOYER') {
        const motif = dto.motif as string;
        const apres = await this.mettreAJour(tx, actuel, {
          statut: StatutProjetActe.RENVOYE,
          motifRenvoi: motif,
        });
        await this.tracer(
          tx,
          id,
          ActionProjetActe.RENVOI,
          actuel.statut,
          StatutProjetActe.RENVOYE,
          actuel.revisionCourante,
          motif,
          user,
        );
        await this.audit.record(tx, {
          action: 'UPDATE',
          entity: 'ProjetActe',
          entityId: id,
          actorId: user.id,
          details: { operation: 'renvoi', revision: actuel.revisionCourante },
        });
        await this.notifier(tx, apres, [...redacteurs], user.id, 'Projet d’acte renvoyé', motif);
        return apres;
      }

      const revision = await tx.revisionProjetActe.findUniqueOrThrow({
        where: { projetId_numero: { projetId: id, numero: actuel.revisionCourante } },
        select: { id: true, rubrique: true, objet: true, sha256: true },
      });
      const acte = await this.courrier.enregistrerActeSigne(
        tx,
        {
          rubrique: revision.rubrique,
          objet: revision.objet,
          dateCourrier: aujourdhui(),
          observations: `Projet d’acte ${id}, révision ${actuel.revisionCourante} (empreinte ${revision.sha256})`,
        },
        user.id,
      );
      const apres = await this.mettreAJour(tx, actuel, {
        statut: StatutProjetActe.SIGNE,
        signeParId: user.id,
        signeLe: new Date(),
        revisionSigneeId: revision.id,
        empreinteSignee: revision.sha256,
        courrierId: acte.id,
      });
      await this.tracer(
        tx,
        id,
        ActionProjetActe.SIGNATURE,
        actuel.statut,
        StatutProjetActe.SIGNE,
        actuel.revisionCourante,
        null,
        user,
      );
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: 'ProjetActe',
        entityId: id,
        actorId: user.id,
        details: {
          operation: 'signature',
          revision: actuel.revisionCourante,
          empreinte: revision.sha256,
          numero: acte.numero,
        },
      });
      await this.notifier(
        tx,
        apres,
        [...redacteurs],
        user.id,
        `Acte signé : ${acte.numero}`,
        `${apres.objet} — enregistré au registre des actes sous le numéro ${acte.numero}`,
      );
      return apres;
    }, OPTIONS_TX);
    return this.versDto(projet);
  }

  // ── Lecture ──────────────────────────────────────────────────────────────

  async lister(query: ListProjetsActesQueryDto): Promise<PaginatedProjetsActesResponseDto> {
    const where: Prisma.ProjetActeWhereInput = {
      ...(query.statut ? { statut: query.statut } : {}),
      ...(query.rubrique ? { rubrique: query.rubrique } : {}),
      ...(query.q ? { objet: { contains: query.q, mode: 'insensitive' as const } } : {}),
    };
    const { page, limit } = query;
    const [lignes, total] = await Promise.all([
      this.prisma.projetActe.findMany({
        where,
        select: PROJET_SELECT,
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.projetActe.count({ where }),
    ]);
    return {
      data: lignes.map((l) => this.versDto(l)),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async detail(id: string): Promise<ProjetActeDetailDto> {
    const projet = await this.prisma.projetActe.findUnique({
      where: { id },
      select: {
        ...PROJET_SELECT,
        revisions: {
          select: { numero: true, objet: true, sha256: true, auteurId: true, createdAt: true, corps: true },
          orderBy: { numero: 'asc' },
        },
        historique: {
          select: {
            action: true,
            statutAvant: true,
            statutApres: true,
            revision: true,
            motif: true,
            acteurId: true,
            createdAt: true,
          },
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        },
      },
    });
    if (!projet) throw new NotFoundException(MESSAGE_PROJET_INTROUVABLE);
    const { revisions, historique, ...ligne } = projet;
    const courante = revisions.find((r) => r.numero === ligne.revisionCourante);
    return {
      ...this.versDto(ligne),
      corps: courante?.corps ?? '',
      revisions: revisions.map(({ corps: _corps, ...resume }) => resume),
      historique,
    };
  }

  async revision(id: string, numero: number): Promise<RevisionProjetActeDto> {
    const revision = await this.prisma.revisionProjetActe.findUnique({
      where: { projetId_numero: { projetId: id, numero } },
      select: {
        numero: true,
        rubrique: true,
        objet: true,
        corps: true,
        sha256: true,
        auteurId: true,
        createdAt: true,
      },
    });
    if (!revision) throw new NotFoundException('Révision introuvable');
    return revision;
  }

  // ── Outils ───────────────────────────────────────────────────────────────

  private async texteInitial(dto: CreerProjetActeDto): Promise<{ rubrique: string; corps: string }> {
    if (!dto.modeleId) {
      if (!dto.rubrique || !dto.corps) {
        throw new BadRequestException('Sans modèle, la rubrique et le texte (corps) sont obligatoires');
      }
      return { rubrique: dto.rubrique, corps: dto.corps };
    }
    if (dto.rubrique !== undefined) {
      throw new BadRequestException('La rubrique est celle du modèle : ne pas la fournir avec un modèle');
    }
    const modele = await this.prisma.modeleActe.findUnique({
      where: { id: dto.modeleId },
      select: { rubrique: true, corps: true, actif: true },
    });
    if (!modele) throw new NotFoundException(MESSAGE_MODELE_INTROUVABLE);
    if (!modele.actif) throw new UnprocessableEntityException('Ce modèle est désactivé');
    return { rubrique: modele.rubrique, corps: dto.corps ?? modele.corps.split(CHAMP_OBJET).join(dto.objet) };
  }

  private async charger(tx: Tx, id: string, version: number): Promise<LigneProjet> {
    const projet = await tx.projetActe.findUnique({ where: { id }, select: PROJET_SELECT });
    if (!projet) throw new NotFoundException(MESSAGE_PROJET_INTROUVABLE);
    if (projet.version !== version) throw new ConflictException(MESSAGE_VERSION);
    return projet;
  }

  private exigerStatut(projet: LigneProjet, statuts: readonly StatutProjetActe[], action: string): void {
    if (!statuts.includes(projet.statut)) {
      throw new ConflictException(`Projet ${projet.statut.toLowerCase()} : il ne peut pas être ${action}`);
    }
  }

  /** Mise à jour conditionnée à la version et au statut lus : une écriture concurrente fait échouer la seconde. */
  private async mettreAJour(
    tx: Tx,
    projet: LigneProjet,
    data: Prisma.ProjetActeUncheckedUpdateManyInput,
  ): Promise<LigneProjet> {
    const { count } = await tx.projetActe.updateMany({
      where: { id: projet.id, version: projet.version, statut: projet.statut },
      data: { ...data, version: { increment: 1 } },
    });
    if (count !== 1) throw new ConflictException(MESSAGE_VERSION);
    return tx.projetActe.findUniqueOrThrow({ where: { id: projet.id }, select: PROJET_SELECT });
  }

  private async tracer(
    tx: Tx,
    projetId: string,
    action: ActionProjetActe,
    statutAvant: StatutProjetActe | null,
    statutApres: StatutProjetActe,
    revision: number,
    motif: string | null,
    user: Appelant,
  ): Promise<void> {
    await tx.historiqueProjetActe.create({
      data: { projetId, action, statutAvant, statutApres, revision, motif, acteurId: user.id },
    });
  }

  /** Comptes ayant rédigé le projet : son créateur et les auteurs de ses révisions. */
  private async redacteurs(tx: Tx, projet: LigneProjet): Promise<Set<string>> {
    const auteurs = await tx.revisionProjetActe.findMany({
      where: { projetId: projet.id },
      select: { auteurId: true },
      distinct: ['auteurId'],
    });
    return new Set([projet.redacteurId, ...auteurs.map((a) => a.auteurId)]);
  }

  private async comptesDesRoles(tx: Tx, roles: readonly string[]): Promise<string[]> {
    const comptes = await tx.utilisateur.findMany({
      where: { estActif: true, roles: { some: { role: { nomRole: { in: [...roles] } } } } },
      select: { id: true },
    });
    return comptes.map((c) => c.id);
  }

  private async notifier(
    tx: Tx,
    projet: LigneProjet,
    destinataires: string[],
    acteurId: string,
    titre: string,
    message?: string,
  ): Promise<void> {
    const ids = destinataires.filter((idCompte) => idCompte !== acteurId);
    if (ids.length === 0) return;
    await this.notifications.notifier(
      tx,
      {
        destinataireIds: ids,
        categorie: CategorieNotification.COURRIER,
        titre: titre.slice(0, 200),
        message: (message ?? projet.objet).slice(0, 2000),
        lien: `/projets-actes/${projet.id}`,
        entity: 'ProjetActe',
        entityId: projet.id,
      },
      acteurId,
    );
  }

  private versDto(l: LigneProjet): ProjetActeDto {
    const { courrier, ...ligne } = l;
    return { ...ligne, numeroActe: courrier?.numero ?? null };
  }
}
