import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditService } from '../common/audit/audit.service';
import { PrismaService } from '../database/prisma/prisma.service';
import { filtreEtudiantsActifsDeClasse } from '../lms-moodle/moodle-sync.service';
import { NotificationsService } from '../notifications/notifications.service';
import { type Occupation, verifierCreneau, verifierSeance } from './conflits';
import { CRENEAU_SELECT, type CreneauRow, versCreneau } from './creneaux.lecture';
import type {
  AnnulerSeanceDto,
  CreerCreneauDto,
  CreneauDto,
  DeplacerSeanceDto,
  ModifierCreneauDto,
} from './dto/emploi-du-temps.dto';
import { type Appelant, HabilitationsEmploiDuTempsService } from './habilitations.service';
import { dateFr, enHeure, enMinutes, jourIso, nomJour, type Plage, versDate, versIso } from './horaires';

const LIEN_ENSEIGNANT = '/enseignant/emploi-du-temps';
const LIEN_ETUDIANT = '/etudiant/emploi-du-temps';

interface Semestre {
  id: string;
  dateDebut: Date;
  dateFin: Date;
}

interface CreneauVerrouille {
  creneau: CreneauRow;
  semestre: Semestre;
}

const occupationDe = (c: CreneauRow, localId: string | null): Occupation => ({
  classeId: c.coursClasse.classe.id,
  enseignantId: c.coursClasse.cours.enseignantId,
  localId,
});

function plageDe(dto: { heureDebut: string; heureFin: string }): Plage {
  const plage = { debut: enMinutes(dto.heureDebut), fin: enMinutes(dto.heureFin) };
  if (plage.debut >= plage.fin) {
    throw new BadRequestException("L'heure de fin doit suivre l'heure de début.");
  }
  return plage;
}

/**
 * Écriture de l'emploi du temps : semaine type et séances annulées ou
 * déplacées. Toute écriture verrouille la ligne du semestre avant de chercher
 * les conflits : deux saisies simultanées ne prennent pas la même salle.
 */
@Injectable()
export class CreneauxService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly habilitations: HabilitationsEmploiDuTempsService,
  ) {}

  // ── Semaine type ──────────────────────────────────────────────────────────

  async creer(dto: CreerCreneauDto, user: Appelant): Promise<CreneauDto> {
    const plage = plageDe(dto);
    const localId = dto.localId ?? null;
    return this.prisma.$transaction(async (tx) => {
      await this.verrouillerSemestre(tx, dto.semestreId);
      const coursClasse = await tx.coursClasse.findUnique({
        where: { id: dto.coursClasseId },
        select: { classeId: true, cours: { select: { enseignantId: true } }, classe: { select: { filiereId: true } } },
      });
      if (!coursClasse) throw new NotFoundException('Ce cours n’est pas rattaché à une classe.');
      await this.habilitations.exigerSaisie(user, coursClasse.classe.filiereId);
      await this.controlerLocal(tx, localId);
      await verifierCreneau(
        tx,
        dto.semestreId,
        { ...plage, jour: dto.jour },
        { classeId: coursClasse.classeId, enseignantId: coursClasse.cours.enseignantId, localId },
        null,
      );

      const cree = await tx.creneauCours.create({
        data: { semestreId: dto.semestreId, coursClasseId: dto.coursClasseId, localId, jour: dto.jour, ...plage },
        select: CRENEAU_SELECT,
      });
      await this.auditer(tx, 'CREATE', cree, user, { coursClasseId: dto.coursClasseId, ...resume(cree) });
      return versCreneau(cree);
    });
  }

  /** Jour, heures ou salle, pour tout le semestre. Le cours, lui, ne change pas. */
  async modifier(id: string, dto: ModifierCreneauDto, user: Appelant): Promise<CreneauDto> {
    const plage = plageDe(dto);
    const localId = dto.localId ?? null;
    return this.prisma.$transaction(async (tx) => {
      const { creneau, semestre } = await this.charger(tx, id, user);
      if (creneau.version !== dto.version) {
        throw new ConflictException('Ce créneau a été modifié entre-temps : rechargez la page.');
      }
      if (dto.jour !== creneau.jour) await this.refuserSiExceptions(tx, id);
      if (localId !== (creneau.local?.id ?? null)) await this.controlerLocal(tx, localId);
      await verifierCreneau(tx, semestre.id, { ...plage, jour: dto.jour }, occupationDe(creneau, localId), id);

      const apres = await tx.creneauCours.update({
        where: { id },
        data: { jour: dto.jour, ...plage, localId, version: { increment: 1 } },
        select: CRENEAU_SELECT,
      });
      await this.auditer(tx, 'UPDATE', apres, user, { avant: resume(creneau), apres: resume(apres) });
      return versCreneau(apres);
    });
  }

  /** Retire le créneau de tout le semestre, avec ses séances annulées ou déplacées. */
  async supprimer(id: string, user: Appelant): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { creneau } = await this.charger(tx, id, user);
      const exceptions = await tx.exceptionSeance.findMany({
        where: { creneauId: id },
        select: { dateOrigine: true, type: true, motif: true },
        orderBy: { dateOrigine: 'asc' },
      });
      await tx.creneauCours.delete({ where: { id } });
      await this.auditer(tx, 'DELETE', creneau, user, {
        coursClasseId: creneau.coursClasse.id,
        ...resume(creneau),
        exceptions: exceptions.map((e) => ({ ...e, dateOrigine: versIso(e.dateOrigine) })),
      });
    });
  }

  // ── Séances annulées ou déplacées ─────────────────────────────────────────

  async annuler(id: string, dto: AnnulerSeanceDto, user: Appelant): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { creneau, semestre } = await this.charger(tx, id, user);
      await this.controlerSeance(tx, creneau, semestre, dto.date);
      await tx.exceptionSeance.create({
        data: { creneauId: id, dateOrigine: versDate(dto.date), type: 'ANNULEE', motif: dto.motif },
      });
      await this.auditer(tx, 'UPDATE', creneau, user, { seance: dto.date, operation: 'ANNULEE', motif: dto.motif });
      await this.prevenir(tx, creneau, user, [dto.date], {
        titre: 'Séance annulée',
        message:
          `${creneau.coursClasse.cours.titre} : la séance du ${dateFr(dto.date)} à ${enHeure(creneau.debut)} ` +
          `est annulée. Motif : ${dto.motif}`,
      });
    });
  }

  async deplacer(id: string, dto: DeplacerSeanceDto, user: Appelant): Promise<void> {
    const plage = plageDe(dto);
    const localId = dto.localId ?? null;
    await this.prisma.$transaction(async (tx) => {
      const { creneau, semestre } = await this.charger(tx, id, user);
      await this.controlerSeance(tx, creneau, semestre, dto.date);
      this.exigerDansSemestre(semestre, dto.nouvelleDate);
      if (dto.nouvelleDate === dto.date && plage.debut === creneau.debut && plage.fin === creneau.fin) {
        if (localId === (creneau.local?.id ?? null)) {
          throw new UnprocessableEntityException('La séance est déjà prévue à cette place.');
        }
      }
      await this.controlerLocal(tx, localId);
      await verifierSeance(
        tx,
        semestre.id,
        { ...plage, date: dto.nouvelleDate },
        occupationDe(creneau, localId),
        { creneauId: id, date: dto.date },
      );

      const { local } = await tx.exceptionSeance.create({
        data: {
          creneauId: id,
          dateOrigine: versDate(dto.date),
          type: 'DEPLACEE',
          motif: dto.motif,
          nouvelleDate: versDate(dto.nouvelleDate),
          nouveauDebut: plage.debut,
          nouvelleFin: plage.fin,
          localId,
        },
        select: { local: { select: { code: true } } },
      });
      await this.auditer(tx, 'UPDATE', creneau, user, {
        seance: dto.date,
        operation: 'DEPLACEE',
        nouvelleDate: dto.nouvelleDate,
        heureDebut: dto.heureDebut,
        heureFin: dto.heureFin,
        localId,
        motif: dto.motif,
      });
      await this.prevenir(tx, creneau, user, [dto.date, dto.nouvelleDate], {
        titre: 'Séance déplacée',
        message:
          `${creneau.coursClasse.cours.titre} : la séance du ${dateFr(dto.date)} à ${enHeure(creneau.debut)} ` +
          `est déplacée au ${dateFr(dto.nouvelleDate)}, de ${dto.heureDebut} à ${dto.heureFin}` +
          `${local ? `, salle ${local.code}` : ''}. Motif : ${dto.motif}`,
      });
    });
  }

  /** Remet la séance à sa place d'origine, si elle est encore libre. */
  async retablir(id: string, date: string, user: Appelant): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { creneau, semestre } = await this.charger(tx, id, user);
      const cle = { creneauId_dateOrigine: { creneauId: id, dateOrigine: versDate(date) } };
      const exception = await tx.exceptionSeance.findUnique({
        where: cle,
        select: { type: true, motif: true, nouvelleDate: true },
      });
      if (!exception) throw new NotFoundException("Cette séance n'est ni annulée ni déplacée.");
      await verifierSeance(
        tx,
        semestre.id,
        { debut: creneau.debut, fin: creneau.fin, date },
        occupationDe(creneau, creneau.local?.id ?? null),
        { creneauId: id, date },
      );
      await tx.exceptionSeance.delete({ where: cle });
      const nouvelleDate = exception.nouvelleDate && versIso(exception.nouvelleDate);
      await this.auditer(tx, 'UPDATE', creneau, user, {
        seance: date,
        operation: 'RETABLIE',
        avant: { type: exception.type, motif: exception.motif, nouvelleDate },
      });
      await this.prevenir(tx, creneau, user, nouvelleDate ? [date, nouvelleDate] : [date], {
        titre: 'Séance rétablie',
        message:
          `${creneau.coursClasse.cours.titre} : la séance du ${dateFr(date)} a bien lieu, ` +
          `de ${enHeure(creneau.debut)} à ${enHeure(creneau.fin)}` +
          `${creneau.local ? `, salle ${creneau.local.code}` : ''}.`,
      });
    });
  }

  // ── Contrôles ─────────────────────────────────────────────────────────────

  private async verrouillerSemestre(tx: Prisma.TransactionClient, id: string): Promise<Semestre> {
    const [semestre] = await tx.$queryRaw<Semestre[]>`
      SELECT "id", "dateDebut", "dateFin" FROM "SemestreAcademique" WHERE "id" = ${id} FOR UPDATE`;
    if (!semestre) throw new NotFoundException('Semestre introuvable.');
    return semestre;
  }

  /** Créneau relu sous le verrou de son semestre (qui ne change jamais). */
  private async charger(tx: Prisma.TransactionClient, id: string, user: Appelant): Promise<CreneauVerrouille> {
    const cible = await tx.creneauCours.findUnique({ where: { id }, select: { semestreId: true } });
    const semestre = cible && (await this.verrouillerSemestre(tx, cible.semestreId));
    const creneau = await tx.creneauCours.findUnique({ where: { id }, select: CRENEAU_SELECT });
    if (!semestre || !creneau) throw new NotFoundException('Créneau introuvable.');
    await this.habilitations.exigerSaisie(user, creneau.coursClasse.classe.filiereId);
    return { creneau, semestre };
  }

  private async controlerLocal(tx: Prisma.TransactionClient, localId: string | null): Promise<void> {
    if (localId === null) return;
    const local = await tx.local.findUnique({
      where: { id: localId },
      select: { code: true, actif: true, enChantier: true },
    });
    if (!local) throw new NotFoundException('Salle introuvable.');
    if (!local.actif) throw new ConflictException(`La salle ${local.code} n'est plus utilisée.`);
    if (local.enChantier) throw new ConflictException(`La salle ${local.code} est en travaux.`);
  }

  private async refuserSiExceptions(tx: Prisma.TransactionClient, creneauId: string): Promise<void> {
    const nombre = await tx.exceptionSeance.count({ where: { creneauId } });
    if (nombre > 0) {
      throw new ConflictException(
        `Le jour ne peut pas changer : ${nombre} séance(s) de ce créneau sont annulées ou déplacées. ` +
          "Rétablissez-les d'abord, ou créez un autre créneau.",
      );
    }
  }

  private exigerDansSemestre(semestre: Semestre, date: string): void {
    const [debut, fin] = [versIso(semestre.dateDebut), versIso(semestre.dateFin)];
    if (date < debut || date > fin) {
      throw new UnprocessableEntityException(
        `Le ${dateFr(date)} est hors du semestre, qui va du ${dateFr(debut)} au ${dateFr(fin)}.`,
      );
    }
  }

  /** La date est bien celle d'une séance, ni annulée ni déplacée. */
  private async controlerSeance(
    tx: Prisma.TransactionClient,
    creneau: CreneauRow,
    semestre: Semestre,
    date: string,
  ): Promise<void> {
    this.exigerDansSemestre(semestre, date);
    if (jourIso(date) !== creneau.jour) {
      throw new UnprocessableEntityException(
        `Aucune séance le ${dateFr(date)} : ce cours a lieu le ${nomJour(creneau.jour)}.`,
      );
    }
    const exception = await tx.exceptionSeance.findUnique({
      where: { creneauId_dateOrigine: { creneauId: creneau.id, dateOrigine: versDate(date) } },
      select: { type: true },
    });
    if (exception) {
      throw new ConflictException(
        `La séance du ${dateFr(date)} est déjà ${exception.type === 'ANNULEE' ? 'annulée' : 'déplacée'} : ` +
          "rétablissez-la d'abord.",
      );
    }
  }

  // ── Trace et notifications ────────────────────────────────────────────────

  private auditer(
    tx: Prisma.TransactionClient,
    action: 'CREATE' | 'UPDATE' | 'DELETE',
    creneau: CreneauRow,
    user: Appelant,
    details: Record<string, unknown>,
  ): Promise<void> {
    return this.audit.record(tx, { action, entity: 'CreneauCours', entityId: creneau.id, actorId: user.id, details });
  }

  /** Enseignant et étudiants actifs de la classe ; rien pour une séance passée. */
  private async prevenir(
    tx: Prisma.TransactionClient,
    creneau: CreneauRow,
    user: Appelant,
    dates: string[],
    texte: { titre: string; message: string },
  ): Promise<void> {
    const aujourdhui = versIso(new Date());
    if (dates.every((date) => date < aujourdhui)) return;

    const [enseignant, etudiants] = await Promise.all([
      tx.enseignant.findUnique({
        where: { id: creneau.coursClasse.cours.enseignantId },
        select: { personnel: { select: { userId: true } } },
      }),
      tx.etudiant.findMany({
        where: filtreEtudiantsActifsDeClasse(creneau.coursClasse.classe.id),
        select: { userId: true },
      }),
    ]);
    const envoyer = (destinataires: Array<string | undefined>, lien: string) => {
      const destinataireIds = destinataires.filter((id): id is string => !!id && id !== user.id);
      if (destinataireIds.length === 0) return Promise.resolve([]);
      return this.notifications.notifier(
        tx,
        { ...texte, destinataireIds, categorie: 'EMPLOI_DU_TEMPS', lien, entity: 'CreneauCours', entityId: creneau.id },
        user.id,
      );
    };
    await envoyer([enseignant?.personnel.userId], LIEN_ENSEIGNANT);
    await envoyer(etudiants.map((e) => e.userId), LIEN_ETUDIANT);
  }
}

function resume(c: CreneauRow): Record<string, unknown> {
  return {
    semestreId: c.semestreId,
    jour: c.jour,
    heureDebut: enHeure(c.debut),
    heureFin: enHeure(c.fin),
    localId: c.local?.id ?? null,
  };
}
