import { ConflictException, Inject, Injectable, NotFoundException, type OnModuleInit } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../database/prisma/prisma.service';
import { DocumentsService } from '../documents/documents.service';
import { versIso } from '../emploi-du-temps/horaires';
import { CONFIG_CERTIFICATIONS, type ConfigCertifications, rolesConsultation } from './certifications.config';
import type { CertificatDto, CertificatsDemandesDto } from './dto/certifications.dto';

type Tx = Prisma.TransactionClient;

/** Registre de numérotation, créé par l'`ADMIN` (aucun registre dans le seed). */
export const REGISTRE_CERTIFICAT = 'CERTIFICATS_CIP';
/** Modèle PDF du worker (`apps/worker/src/documents-pdf/modeles.ts`). */
export const MODELE_CERTIFICAT = 'CERTIFICAT_CIP_V1';
/** Objet métier du document et de l'audit. */
export const ENTITE_PARTICIPANT = 'ParticipantCertification';
/** Par appel : la ligne du compteur de numéros reste verrouillée jusqu'au bout. */
export const CERTIFICATS_PAR_LOT = 50;

const REUSSITE_SELECT = {
  id: true,
  nom: true,
  prenom: true,
  dateNaissance: true,
  decideLe: true,
  session: { select: { intitule: true, dateDebut: true, dateFin: true } },
} satisfies Prisma.ParticipantCertificationSelect;

type Reussite = Prisma.ParticipantCertificationGetPayload<{ select: typeof REUSSITE_SELECT }>;

/**
 * Données figées du certificat. CONTRAT avec le worker : `DonneesCertificatCip`
 * dans apps/worker/src/documents-pdf/modeles.ts. L'assiduité n'y figure pas.
 */
export function donneesCertificat(r: Reussite & { decideLe: Date }): Record<string, unknown> {
  return {
    participantId: r.id,
    participant: { nom: r.nom, prenom: r.prenom, dateNaissance: versIso(r.dateNaissance) },
    programme: {
      intitule: r.session.intitule,
      dateDebut: versIso(r.session.dateDebut),
      dateFin: versIso(r.session.dateFin),
    },
    dateDecision: versIso(r.decideLe),
  };
}

/**
 * Certificats : documents numérotés du socle B-06 (PDF, QR code de
 * vérification), un seul en vigueur par participant. Un certificat révoqué par
 * l'`ADMIN` peut être remplacé.
 */
@Injectable()
export class CertificatsService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly documents: DocumentsService,
    @Inject(CONFIG_CERTIFICATIONS) private readonly config: ConfigCertifications,
  ) {}

  onModuleInit(): void {
    this.documents.enregistrerRegleLecture(MODELE_CERTIFICAT, (utilisateur) =>
      utilisateur.roles.some((role) => rolesConsultation(this.config).includes(role)),
    );
  }

  async registreDisponible(tx: Tx = this.prisma): Promise<boolean> {
    const registre = await tx.registreNumerotation.findUnique({
      where: { code: REGISTRE_CERTIFICAT },
      select: { actif: true },
    });
    return registre?.actif === true;
  }

  async compterADemander(sessionId: string, tx: Tx = this.prisma): Promise<number> {
    const [{ total }] = await tx.$queryRaw<[{ total: number }]>`
      SELECT COUNT(*)::int AS "total" FROM "ParticipantCertification" p WHERE ${this.sansCertificat(sessionId)}`;
    return total;
  }

  /** Demande les certificats des réussites qui n'en ont pas, un lot à la fois. */
  async demander(sessionId: string, demandeurId: string): Promise<CertificatsDemandesDto> {
    return this.prisma.$transaction(
      async (tx) => {
        // Verrou de la session : deux demandes simultanées ne doublent aucun certificat.
        const session = await tx.$queryRaw<unknown[]>`
          SELECT "id" FROM "SessionCertifiante" WHERE "id" = ${sessionId} FOR UPDATE`;
        if (session.length === 0) throw new NotFoundException('Session introuvable');
        if (!(await this.registreDisponible(tx))) {
          throw new ConflictException(
            `L’administrateur doit d’abord créer et activer le registre de numérotation ${REGISTRE_CERTIFICAT}`,
          );
        }
        // Fiches verrouillées aussi : un résultat ne s'annule pas pendant la demande.
        const lot = await tx.$queryRaw<Array<{ id: string }>>`
          SELECT p."id" FROM "ParticipantCertification" p WHERE ${this.sansCertificat(sessionId)}
          ORDER BY p."nom", p."prenom", p."id" LIMIT ${CERTIFICATS_PAR_LOT} FOR UPDATE OF p`;
        const reussites = await tx.participantCertification.findMany({
          where: { id: { in: lot.map((p) => p.id) }, reussi: true },
          select: REUSSITE_SELECT,
          orderBy: [{ nom: 'asc' }, { prenom: 'asc' }, { id: 'asc' }],
        });
        for (const r of reussites) {
          await this.documents.demander(tx, {
            registre: REGISTRE_CERTIFICAT,
            modele: MODELE_CERTIFICAT,
            entity: ENTITE_PARTICIPANT,
            entityId: r.id,
            donnees: donneesCertificat({ ...r, decideLe: r.decideLe! }),
            demandeurId,
          });
        }
        return { demandes: reussites.length, restants: await this.compterADemander(sessionId, tx) };
      },
      { timeout: 30_000, maxWait: 5_000 },
    );
  }

  /** Dernier certificat demandé pour chaque participant (révoqué compris). */
  async derniers(participantIds: string[], tx: Tx = this.prisma): Promise<Map<string, CertificatDto>> {
    if (participantIds.length === 0) return new Map();
    const documents = await tx.documentGenere.findMany({
      where: { entity: ENTITE_PARTICIPANT, entityId: { in: participantIds }, modele: MODELE_CERTIFICAT },
      select: { id: true, numero: true, statut: true, fichierId: true, revoqueLe: true, entityId: true },
      orderBy: [{ demandeLe: 'desc' }, { sequence: 'desc' }],
    });
    const parParticipant = new Map<string, CertificatDto>();
    for (const { id, entityId, ...reste } of documents) {
      if (entityId && !parParticipant.has(entityId)) parParticipant.set(entityId, { documentId: id, ...reste });
    }
    return parParticipant;
  }

  private sansCertificat(sessionId: string): Prisma.Sql {
    return Prisma.sql`
      p."sessionId" = ${sessionId} AND p."reussi" AND NOT EXISTS (
        SELECT 1 FROM "DocumentGenere" d
        WHERE d."entity" = ${ENTITE_PARTICIPANT} AND d."entityId" = p."id"
          AND d."modele" = ${MODELE_CERTIFICAT} AND d."revoqueLe" IS NULL)`;
  }
}
