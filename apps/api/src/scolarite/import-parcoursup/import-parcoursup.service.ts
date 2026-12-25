import {
  BadRequestException,
  ConflictException,
  HttpException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  LigneImportParcoursup,
  Prisma,
  StatutImportParcoursup,
  StatutLigneParcoursup,
} from '@prisma/client';
import { createHash } from 'crypto';
import { AuditService } from '../../common/audit/audit.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { assainirNomFichier } from '../../storage/signature-fichier';
import type { FichierRecu } from '../../storage/storage.types';
import { CompteInitial, EtudiantService } from '../etudiants/etudiant.service';
import { DossierInscriptionCreationService } from '../registration/dossier-inscription-creation.service';
import {
  cleIdentite,
  ContexteRapprochement,
  controlerLignes,
  determinerSort,
  estIdentifiee,
  EtudiantConnu,
  IdentiteLigne,
  LigneAnalysee,
} from './analyse-lignes';
import {
  ApplicationImportParcoursupResponseDto,
  BilanImportParcoursupDto,
  DeposerImportParcoursupDto,
  DepotImportParcoursupResponseDto,
  ImportParcoursupDetailResponseDto,
  ImportParcoursupResponseDto,
  LigneParcoursupResponseDto,
  ListImportsParcoursupQueryDto,
  ListLignesParcoursupQueryDto,
  PaginatedImportsParcoursupResponseDto,
  PaginatedLignesParcoursupResponseDto,
} from './dto/import-parcoursup.dto';
import { CONFIG_IMPORT_PARCOURSUP, type ConfigImportParcoursup } from './import-parcoursup.config';
import { lireFichier } from './lecture-fichier';

const ENTITE = 'ImportParcoursup';

/** Lignes qui restent à appliquer. */
const EN_ATTENTE: StatutLigneParcoursup[] = [
  StatutLigneParcoursup.A_CREER,
  StatutLigneParcoursup.A_RATTACHER,
];

/** Lignes insérées par requête (PostgreSQL limite les paramètres à 65 535). */
const TRANCHE_INSERTION = 1000;

/**
 * Temps au-delà duquel une requête d'application s'arrête entre deux lignes,
 * même si son lot n'est pas fini : sur une base distante, la réponse doit
 * partir avant le délai d'attente du client.
 */
const BUDGET_APPLICATION_MS = 20_000;

const OPTIONS_TX = {
  timeout: 30_000,
  maxWait: 5_000,
  isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
};

const IMPORT_SELECT = {
  id: true,
  statut: true,
  anneeId: true,
  classeParDefautId: true,
  nomFichier: true,
  sha256: true,
  nombreLignes: true,
  colonnesReconnues: true,
  colonnesIgnorees: true,
  createdAt: true,
  valideLe: true,
  termineLe: true,
  abandonneLe: true,
  motifAbandon: true,
  anneeUniversitaire: { select: { libelle: true } },
} satisfies Prisma.ImportParcoursupSelect;

type ImportRow = Prisma.ImportParcoursupGetPayload<{ select: typeof IMPORT_SELECT }>;

const LIGNE_SELECT = {
  id: true,
  numero: true,
  statut: true,
  motifs: true,
  ine: true,
  nom: true,
  prenom: true,
  email: true,
  dateNaissance: true,
  telephone: true,
  codeClasse: true,
  classeId: true,
  etudiantId: true,
  dossierId: true,
} satisfies Prisma.LigneImportParcoursupSelect;

/**
 * Import des fichiers d'export Parcoursup (chantier S-02).
 *
 * 1. `deposer` lit et analyse le fichier. Rien n'est créé : chaque ligne reçoit
 *    un sort (à créer, à rattacher, doublon, rejetée) et ses raisons.
 * 2. La Scolarité consulte le rapport, peut écarter des lignes, puis
 *    `valider` (ou `abandonner`).
 * 3. `appliquer` crée par lots les étudiants et leurs dossiers BROUILLON. Le
 *    dossier suit ensuite le circuit d'inscription ordinaire, validation
 *    physique et reçu compris : l'import n'inscrit personne.
 *
 * Rejouable sans doublon (REGLES § 3 règle 3) : chaque ligne est appliquée
 * dans sa propre transaction, qui la marque IMPORTEE en même temps qu'elle
 * crée l'étudiant et le dossier. Une coupure laisse les lignes suivantes en
 * attente, la même requête les reprend. Aucune donnée existante n'est
 * modifiée : un étudiant déjà connu garde sa fiche.
 */
@Injectable()
export class ImportParcoursupService {
  private readonly logger = new Logger(ImportParcoursupService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly etudiants: EtudiantService,
    private readonly dossiers: DossierInscriptionCreationService,
    @Inject(CONFIG_IMPORT_PARCOURSUP) private readonly config: ConfigImportParcoursup,
  ) {}

  // ── Dépôt et analyse ──────────────────────────────────────────────────────

  async deposer(
    fichier: FichierRecu | undefined,
    dto: DeposerImportParcoursupDto,
    actorId: string,
  ): Promise<DepotImportParcoursupResponseDto> {
    if (!fichier) throw new BadRequestException('Fichier absent (champ « fichier » attendu)');
    const classeParDefautId = dto.classeParDefautId ?? null;
    await this.verifierReferences(dto.anneeId, classeParDefautId);

    const sha256 = createHash('sha256').update(fichier.buffer).digest('hex');
    const cleEnCours = [dto.anneeId, sha256, classeParDefautId ?? ''].join(':');
    const ouvert = await this.trouverOuvert(cleEnCours);
    if (ouvert) return ouvert;

    const lu = lireFichier(fichier.buffer, this.config);
    const lignes = await this.analyser(lu.lignes, dto.anneeId, classeParDefautId);

    try {
      const cree = await this.prisma.$transaction(async (tx) => {
        const importe = await tx.importParcoursup.create({
          data: {
            anneeId: dto.anneeId,
            classeParDefautId,
            nomFichier: assainirNomFichier(fichier.originalname),
            sha256,
            nombreLignes: lignes.length,
            colonnesReconnues: lu.colonnesReconnues,
            colonnesIgnorees: lu.colonnesIgnorees,
            cleEnCours,
            importeParId: actorId,
          },
          select: IMPORT_SELECT,
        });
        for (let i = 0; i < lignes.length; i += TRANCHE_INSERTION) {
          await tx.ligneImportParcoursup.createMany({
            data: lignes
              .slice(i, i + TRANCHE_INSERTION)
              .map((ligne) => ({ ...ligne, importId: importe.id })),
          });
        }
        await this.audit.record(tx, {
          action: 'CREATE',
          entity: ENTITE,
          entityId: importe.id,
          actorId,
          details: { anneeId: dto.anneeId, classeParDefautId, sha256, nombreLignes: lignes.length },
        });
        return importe;
      }, OPTIONS_TX);
      return { ...(await this.versDetail(cree)), nouveau: true };
    } catch (erreur) {
      // Même fichier déposé deux fois au même instant : le second dépôt
      // renvoie l'import du premier.
      if (estViolationUnicite(erreur)) {
        const concurrent = await this.trouverOuvert(cleEnCours);
        if (concurrent) return concurrent;
      }
      throw erreur;
    }
  }

  // ── Lecture ───────────────────────────────────────────────────────────────

  async lister(query: ListImportsParcoursupQueryDto): Promise<PaginatedImportsParcoursupResponseDto> {
    const { page, limit, statut, anneeId } = query;
    const where: Prisma.ImportParcoursupWhereInput = { statut, anneeId };
    const [imports, total] = await Promise.all([
      this.prisma.importParcoursup.findMany({
        where,
        select: IMPORT_SELECT,
        orderBy: [{ createdAt: 'desc' }, { id: 'asc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.importParcoursup.count({ where }),
    ]);
    const bilans = await this.bilans(imports.map((i) => i.id));
    return {
      data: imports.map((i) => versResume(i, bilans.get(i.id)!)),
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async trouver(id: string): Promise<ImportParcoursupDetailResponseDto> {
    return this.versDetail(await this.trouverOuEchouer(id));
  }

  /** Lignes d'un import : identités d'étudiants, consultation journalisée. */
  async listerLignes(
    id: string,
    query: ListLignesParcoursupQueryDto,
    actorId: string,
  ): Promise<PaginatedLignesParcoursupResponseDto> {
    await this.trouverOuEchouer(id);
    const { page, limit, statut } = query;
    const where: Prisma.LigneImportParcoursupWhereInput = { importId: id, statut };
    const [data, total] = await Promise.all([
      this.prisma.ligneImportParcoursup.findMany({
        where,
        select: LIGNE_SELECT,
        orderBy: { numero: 'asc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.ligneImportParcoursup.count({ where }),
    ]);
    await this.audit.recordConsultation(this.prisma, {
      entity: ENTITE,
      entityId: id,
      actorId,
      details: { objet: 'lignes', statut: statut ?? null, page },
    });
    return { data, meta: { total, page, limit, totalPages: Math.ceil(total / limit) } };
  }

  // ── Décisions de la Scolarité ─────────────────────────────────────────────

  /** Écarte une ligne avant la validation : elle ne sera pas importée. */
  async ecarter(
    id: string,
    ligneId: string,
    motif: string,
    actorId: string,
  ): Promise<LigneParcoursupResponseDto> {
    return this.prisma.$transaction(async (tx) => {
      await this.verrouillerAValider(tx, id);
      const ligne = await tx.ligneImportParcoursup.findFirst({
        where: { id: ligneId, importId: id },
        select: { statut: true },
      });
      if (!ligne) throw new NotFoundException('Ligne introuvable dans cet import');
      if (!EN_ATTENTE.includes(ligne.statut)) {
        throw new ConflictException(`Cette ligne n’est pas à importer (${ligne.statut})`);
      }
      const ecartee = await tx.ligneImportParcoursup.update({
        where: { id: ligneId },
        data: { statut: StatutLigneParcoursup.ECARTEE, motifs: [motif], traiteeLe: new Date() },
        select: LIGNE_SELECT,
      });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: ENTITE,
        entityId: id,
        actorId,
        details: { operation: 'ECART', ligneId, numero: ecartee.numero, motif },
      });
      return ecartee;
    }, OPTIONS_TX);
  }

  /** Autorise la création des étudiants et des dossiers des lignes en attente. */
  async valider(id: string, actorId: string): Promise<ImportParcoursupDetailResponseDto> {
    await this.prisma.$transaction(async (tx) => {
      await this.verrouillerAValider(tx, id);
      const aImporter = await tx.ligneImportParcoursup.count({
        where: { importId: id, statut: { in: EN_ATTENTE } },
      });
      if (aImporter === 0) {
        throw new UnprocessableEntityException(
          'Aucune ligne à importer : corriger le fichier et le redéposer, ou abandonner cet import',
        );
      }
      await tx.importParcoursup.update({
        where: { id },
        data: { statut: StatutImportParcoursup.EN_COURS, valideParId: actorId, valideLe: new Date() },
      });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: ENTITE,
        entityId: id,
        actorId,
        details: { operation: 'VALIDATION', lignesAImporter: aImporter },
      });
    }, OPTIONS_TX);
    return this.trouver(id);
  }

  /** Abandonne un import non validé. Le rapport reste consultable. */
  async abandonner(
    id: string,
    motif: string,
    actorId: string,
  ): Promise<ImportParcoursupDetailResponseDto> {
    await this.prisma.$transaction(async (tx) => {
      await this.verrouillerAValider(tx, id);
      await tx.importParcoursup.update({
        where: { id },
        data: {
          statut: StatutImportParcoursup.ABANDONNE,
          abandonneParId: actorId,
          abandonneLe: new Date(),
          motifAbandon: motif,
          cleEnCours: null,
        },
      });
      await this.audit.record(tx, {
        action: 'UPDATE',
        entity: ENTITE,
        entityId: id,
        actorId,
        details: { operation: 'ABANDON', motif },
      });
    }, OPTIONS_TX);
    return this.trouver(id);
  }

  // ── Application ───────────────────────────────────────────────────────────

  /**
   * Applique le lot suivant d'un import validé. À rappeler tant que
   * `restantes` n'est pas nul ; sans effet sur un import terminé.
   */
  async appliquer(id: string, actorId: string): Promise<ApplicationImportParcoursupResponseDto> {
    const importe = await this.trouverOuEchouer(id);
    if (importe.statut === StatutImportParcoursup.TERMINE) {
      return { ...(await this.versDetail(importe)), traitees: 0, restantes: 0 };
    }
    if (importe.statut !== StatutImportParcoursup.EN_COURS) {
      throw new ConflictException(
        `Import ${importe.statut} : il doit être validé avant d’être appliqué`,
      );
    }

    const debut = Date.now();
    const lignes = await this.prisma.ligneImportParcoursup.findMany({
      where: { importId: id, statut: { in: EN_ATTENTE } },
      orderBy: { numero: 'asc' },
      take: this.config.tailleLot,
    });
    let traitees = 0;
    if (lignes.length > 0) {
      // La base a pu changer depuis l'analyse (fiche créée à la main, INE
      // corrigé…) : le rapprochement est refait avant d'écrire.
      const [contexte, compte] = await Promise.all([
        this.chargerContexte(lignes as Array<LigneImportParcoursup & IdentiteLigne>, importe.anneeId),
        this.etudiants.preparerCompteInitial(),
      ]);
      for (const ligne of lignes) {
        if (await this.appliquerLigne(ligne, importe.anneeId, contexte, compte, actorId)) traitees++;
        if (Date.now() - debut > BUDGET_APPLICATION_MS) break;
      }
    }

    const restantes = await this.cloturerSiFini(id, traitees, actorId);
    return { ...(await this.trouver(id)), traitees, restantes };
  }

  /** Vrai si cette requête a fixé le sort de la ligne (une seule y parvient). */
  private async appliquerLigne(
    ligne: LigneImportParcoursup,
    anneeId: string,
    contexte: ContexteRapprochement,
    compte: CompteInitial,
    actorId: string,
  ): Promise<boolean> {
    // Une ligne en attente a passé tous les contrôles : ses valeurs sont là.
    const identite = ligne as LigneImportParcoursup & IdentiteLigne;
    const sort = determinerSort(identite, contexte);
    if (sort.statut !== ligne.statut || sort.etudiantId !== ligne.etudiantId) {
      const prevu = EN_ATTENTE.includes(sort.statut);
      return this.fixerSort(ligne, {
        ...sort,
        ...(prevu && {
          statut: StatutLigneParcoursup.REJETEE,
          motifs: ['La situation de l’étudiant a changé depuis l’analyse : redéposer le fichier'],
        }),
      });
    }
    if (ligne.classeId === null) {
      return this.refuserLigne(ligne, 'La classe de cette ligne n’existe plus');
    }
    const classeId = ligne.classeId;

    try {
      return await this.prisma.$transaction(async (tx) => {
        // Prise de la ligne : une requête concurrente attend ici, puis la
        // trouve déjà traitée.
        const { count } = await tx.ligneImportParcoursup.updateMany({
          where: { id: ligne.id, statut: ligne.statut },
          data: { statut: StatutLigneParcoursup.IMPORTEE, traiteeLe: new Date() },
        });
        if (count === 0) return false;

        const etudiantId =
          ligne.etudiantId ??
          (
            await this.etudiants.creerDansTransaction(
              tx,
              {
                nom: identite.nom,
                prenom: identite.prenom,
                email: identite.email,
                telephone: ligne.telephone ?? undefined,
                ine: identite.ine,
                dateNaissance: new Date(`${identite.dateNaissance}T00:00:00.000Z`),
              },
              compte,
              actorId,
            )
          ).id;
        const dossier = await this.dossiers.creerDansTransaction(
          tx,
          { etudiantId, anneeId, classeId },
          actorId,
        );
        await tx.ligneImportParcoursup.update({
          where: { id: ligne.id },
          data: { etudiantId, dossierId: dossier.id },
        });
        return true;
      }, OPTIONS_TX);
    } catch (erreur) {
      // Refus métier (dossier créé entre-temps, INE ou e-mail pris au même
      // instant) : la ligne est rejetée, les autres continuent. Toute autre
      // erreur remonte et laisse la ligne en attente, donc rejouable.
      if (estViolationUnicite(erreur)) {
        return this.refuserLigne(ligne, 'INE, adresse e-mail ou dossier créé entre-temps : redéposer le fichier');
      }
      if (erreur instanceof HttpException && erreur.getStatus() < 500) {
        return this.refuserLigne(ligne, erreur.message);
      }
      throw erreur;
    }
  }

  private refuserLigne(ligne: LigneImportParcoursup, motif: string): Promise<boolean> {
    return this.fixerSort(ligne, {
      statut: StatutLigneParcoursup.REJETEE,
      motifs: [motif],
      etudiantId: ligne.etudiantId,
      dossierId: null,
    });
  }

  private async fixerSort(
    ligne: LigneImportParcoursup,
    sort: Pick<LigneAnalysee, 'statut' | 'motifs' | 'etudiantId' | 'dossierId'>,
  ): Promise<boolean> {
    const { count } = await this.prisma.ligneImportParcoursup.updateMany({
      where: { id: ligne.id, statut: ligne.statut },
      data: { ...sort, traiteeLe: new Date() },
    });
    return count === 1;
  }

  /** Journalise le lot et termine l'import quand plus rien n'attend. */
  private async cloturerSiFini(id: string, traitees: number, actorId: string): Promise<number> {
    return this.prisma.$transaction(async (tx) => {
      const restantes = await tx.ligneImportParcoursup.count({
        where: { importId: id, statut: { in: EN_ATTENTE } },
      });
      let termine = false;
      if (restantes === 0) {
        const { count } = await tx.importParcoursup.updateMany({
          where: { id, statut: StatutImportParcoursup.EN_COURS },
          data: {
            statut: StatutImportParcoursup.TERMINE,
            termineLe: new Date(),
            cleEnCours: null,
          },
        });
        termine = count === 1;
      }
      if (traitees > 0 || termine) {
        await this.audit.record(tx, {
          action: 'UPDATE',
          entity: ENTITE,
          entityId: id,
          actorId,
          details: { operation: 'APPLICATION', traitees, restantes, termine },
        });
      }
      if (termine) this.logger.log(`Import Parcoursup terminé : ${id}`);
      return restantes;
    }, OPTIONS_TX);
  }

  // ── Analyse ───────────────────────────────────────────────────────────────

  private async analyser(
    lignesFichier: Parameters<typeof controlerLignes>[0],
    anneeId: string,
    classeParDefautId: string | null,
  ): Promise<LigneAnalysee[]> {
    const codes = [...new Set(lignesFichier.flatMap((l) => l.valeurs.classe?.toUpperCase() ?? []))];
    const classes = codes.length
      ? await this.prisma.$queryRaw<Array<{ id: string; code: string }>>`
          SELECT "id", upper("codeClasse") AS "code" FROM "Classe"
          WHERE upper("codeClasse") = ANY(${codes}::text[])`
      : [];
    const lignes = controlerLignes(
      lignesFichier,
      new Map(classes.map((c) => [c.code, c.id])),
      classeParDefautId,
    );

    const recevables = lignes.filter(estIdentifiee);
    const contexte = await this.chargerContexte(recevables, anneeId);
    for (const ligne of recevables) Object.assign(ligne, determinerSort(ligne, contexte));
    return lignes;
  }

  /** Étudiants, adresses et dossiers de l'année concernés par ces lignes. */
  private async chargerContexte(
    lignes: IdentiteLigne[],
    anneeId: string,
  ): Promise<ContexteRapprochement> {
    if (lignes.length === 0) {
      return { parIne: new Map(), parIdentite: new Map(), emailsPris: new Set(), dossiers: new Map() };
    }
    const ines = lignes.map((l) => l.ine);
    const dates = [...new Set(lignes.map((l) => l.dateNaissance))];
    const emails = lignes.map((l) => l.email.toLowerCase());

    const [etudiants, comptes] = await Promise.all([
      this.prisma.$queryRaw<EtudiantConnu[]>`
        SELECT e."id", e."ine", u."nom", u."prenom",
               to_char(e."dateNaissance", 'YYYY-MM-DD') AS "dateNaissance"
        FROM "Etudiant" e
        JOIN "Utilisateur" u ON u."id" = e."userId"
        WHERE e."ine" = ANY(${ines}::text[])
           OR to_char(e."dateNaissance", 'YYYY-MM-DD') = ANY(${dates}::text[])`,
      this.prisma.$queryRaw<Array<{ email: string }>>`
        SELECT lower("email") AS "email" FROM "Utilisateur"
        WHERE lower("email") = ANY(${emails}::text[])`,
    ]);
    const parIne = new Map(etudiants.flatMap((e) => (e.ine ? [[e.ine, e] as const] : [])));
    const connus = [...new Set(ines)].flatMap((ine) => parIne.get(ine)?.id ?? []);
    const dossiers = connus.length
      ? await this.prisma.dossierInscription.findMany({
          where: { anneeId, etudiantId: { in: connus } },
          select: { id: true, etudiantId: true },
        })
      : [];

    return {
      parIne,
      parIdentite: new Map(etudiants.map((e) => [cleIdentite(e), e])),
      emailsPris: new Set(comptes.map((c) => c.email)),
      dossiers: new Map(dossiers.map((d) => [d.etudiantId, d.id])),
    };
  }

  // ── Helpers privés ────────────────────────────────────────────────────────

  private async verifierReferences(anneeId: string, classeId: string | null): Promise<void> {
    const [annee, classe] = await Promise.all([
      this.prisma.anneeUniversitaire.findUnique({ where: { id: anneeId }, select: { id: true } }),
      classeId
        ? this.prisma.classe.findUnique({ where: { id: classeId }, select: { id: true } })
        : null,
    ]);
    if (!annee) throw new NotFoundException(`Année universitaire introuvable (id: ${anneeId})`);
    if (classeId && !classe) throw new NotFoundException(`Classe introuvable (id: ${classeId})`);
  }

  private async trouverOuvert(cleEnCours: string): Promise<DepotImportParcoursupResponseDto | null> {
    const ouvert = await this.prisma.importParcoursup.findUnique({
      where: { cleEnCours },
      select: IMPORT_SELECT,
    });
    return ouvert ? { ...(await this.versDetail(ouvert)), nouveau: false } : null;
  }

  private async trouverOuEchouer(id: string): Promise<ImportRow> {
    const importe = await this.prisma.importParcoursup.findUnique({
      where: { id },
      select: IMPORT_SELECT,
    });
    if (!importe) throw new NotFoundException('Import Parcoursup introuvable');
    return importe;
  }

  /** Verrouille l'import : écart, validation et abandon sont sérialisés. */
  private async verrouillerAValider(tx: Prisma.TransactionClient, id: string): Promise<void> {
    const [importe] = await tx.$queryRaw<Array<{ statut: StatutImportParcoursup }>>`
      SELECT "statut"::text AS "statut" FROM "ImportParcoursup" WHERE "id" = ${id} FOR UPDATE`;
    if (!importe) throw new NotFoundException('Import Parcoursup introuvable');
    if (importe.statut !== StatutImportParcoursup.A_VALIDER) {
      throw new ConflictException(`Import ${importe.statut} : cette action n’est possible qu’avant la validation`);
    }
  }

  private async bilans(ids: string[]): Promise<Map<string, BilanImportParcoursupDto>> {
    const comptes = await this.prisma.ligneImportParcoursup.groupBy({
      by: ['importId', 'statut'],
      where: { importId: { in: ids } },
      _count: { _all: true },
    });
    const bilans = new Map(
      ids.map((id) => [
        id,
        { A_CREER: 0, A_RATTACHER: 0, DOUBLON: 0, REJETEE: 0, ECARTEE: 0, IMPORTEE: 0 },
      ]),
    );
    for (const { importId, statut, _count } of comptes) bilans.get(importId)![statut] = _count._all;
    return bilans;
  }

  private async versDetail(importe: ImportRow): Promise<ImportParcoursupDetailResponseDto> {
    const bilan = (await this.bilans([importe.id])).get(importe.id)!;
    return {
      ...versResume(importe, bilan),
      sha256: importe.sha256,
      colonnesReconnues: importe.colonnesReconnues as Record<string, string>,
      colonnesIgnorees: importe.colonnesIgnorees,
    };
  }
}

function versResume(i: ImportRow, bilan: BilanImportParcoursupDto): ImportParcoursupResponseDto {
  return {
    id: i.id,
    statut: i.statut,
    anneeId: i.anneeId,
    annee: i.anneeUniversitaire.libelle,
    classeParDefautId: i.classeParDefautId,
    nomFichier: i.nomFichier,
    nombreLignes: i.nombreLignes,
    bilan,
    deposeLe: i.createdAt,
    valideLe: i.valideLe,
    termineLe: i.termineLe,
    abandonneLe: i.abandonneLe,
    motifAbandon: i.motifAbandon,
  };
}

function estViolationUnicite(erreur: unknown): boolean {
  return erreur instanceof Prisma.PrismaClientKnownRequestError && erreur.code === 'P2002';
}
