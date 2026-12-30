import { Injectable, type OnModuleInit } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../../auth/interfaces/auth.interfaces';
import { PrismaService } from '../../database/prisma/prisma.service';
import { type DocumentPourLecture, DocumentsService } from '../../documents/documents.service';
import {
  type AttestationInscriptionDto,
  type AttestationSupportITData,
  ENTITE_ATTESTATION_IT,
  MODELE_ATTESTATION_IT,
  REGISTRE_ATTESTATION_IT,
  type ReussiteFormation,
} from './attestation.types';

/** Rôle qui lit toutes les attestations du support informatique. */
const ROLE_LECTURE = 'RESPONSABLE_IT';

/** Limites du modèle PDF : un titre plus long ferait échouer la génération. */
const TITRE_MAX = 300;
const NIVEAU_MAX = 100;

const DOCUMENT_SELECT = {
  id: true,
  numero: true,
  statut: true,
  entityId: true,
  demandeLe: true,
  fichierId: true,
  revoqueLe: true,
} satisfies Prisma.DocumentGenereSelect;

type DocumentRow = Prisma.DocumentGenereGetPayload<{ select: typeof DOCUMENT_SELECT }>;

function versDto(d: DocumentRow): AttestationInscriptionDto {
  return {
    documentId: d.id,
    numero: d.numero,
    statut: d.statut,
    demandeLe: d.demandeLe,
    fichierId: d.fichierId,
    revoqueLe: d.revoqueLe,
  };
}

const dateIso = (date: Date): string => date.toISOString().slice(0, 10);

/**
 * Données figées de l'attestation. CONTRAT avec le worker :
 * `DonneesAttestationSupportIT` dans apps/worker/src/documents-pdf/modeles.ts.
 * La note n'y figure pas.
 */
export function donneesAttestation(r: ReussiteFormation): Record<string, unknown> {
  return {
    inscriptionId: r.inscriptionId,
    participant: { nom: r.participantNom, prenom: r.participantPrenom },
    formation: {
      titre: r.coursTitre.trim().slice(0, TITRE_MAX),
      niveau: r.coursNiveau.trim().slice(0, NIVEAU_MAX),
    },
    dateReussite: dateIso(r.dateReussite),
  };
}

/**
 * Attestations des formations du support informatique : documents numérotés
 * du socle B-06 (PDF, QR code de vérification), rattachés à l'inscription
 * réussie. Signataire et valeur officielle non arrêtés par l'ISSEG : le PDF
 * ne porte aucune signature.
 */
@Injectable()
export class AttestationService implements OnModuleInit {
  constructor(
    private readonly prisma: PrismaService,
    private readonly documents: DocumentsService,
  ) {}

  /** Lecture (métadonnées et PDF) : le participant et le responsable IT. */
  onModuleInit(): void {
    this.documents.enregistrerRegleLecture(MODELE_ATTESTATION_IT, (utilisateur, document) =>
      this.peutLire(utilisateur, document),
    );
  }

  /** Vrai si l'`ADMIN` a créé le registre et qu'il est actif. */
  async registreDisponible(tx: Prisma.TransactionClient): Promise<boolean> {
    const registre = await tx.registreNumerotation.findUnique({
      where: { code: REGISTRE_ATTESTATION_IT },
      select: { actif: true },
    });
    return registre?.actif === true;
  }

  /** Demande le document dans la transaction de l'appelant. */
  async demander(
    tx: Prisma.TransactionClient,
    reussite: ReussiteFormation,
    demandeurId: string,
  ): Promise<AttestationSupportITData> {
    const document = await this.documents.demander(tx, {
      registre: REGISTRE_ATTESTATION_IT,
      modele: MODELE_ATTESTATION_IT,
      entity: ENTITE_ATTESTATION_IT,
      entityId: reussite.inscriptionId,
      donnees: donneesAttestation(reussite),
      demandeurId,
    });
    return {
      participantNom: reussite.participantNom,
      participantPrenom: reussite.participantPrenom,
      coursTitre: reussite.coursTitre,
      dateReussite: reussite.dateReussite,
      numeroReference: document.numero,
      contenu:
        `Attestation de formation – Support informatique\n` +
        `Délivrée à : ${reussite.participantPrenom} ${reussite.participantNom}\n` +
        `Formation : ${reussite.coursTitre}\n` +
        `Date de réussite : ${dateIso(reussite.dateReussite)}\n` +
        `Numéro : ${document.numero}`,
      documentId: document.id,
    };
  }

  /** Dernière attestation demandée pour chaque inscription (révoquée comprise). */
  async dernieres(
    inscriptionIds: string[],
    tx: Prisma.TransactionClient = this.prisma,
  ): Promise<Map<string, AttestationInscriptionDto>> {
    if (inscriptionIds.length === 0) return new Map();
    const documents = await tx.documentGenere.findMany({
      where: {
        entity: ENTITE_ATTESTATION_IT,
        entityId: { in: inscriptionIds },
        modele: MODELE_ATTESTATION_IT,
      },
      select: DOCUMENT_SELECT,
      orderBy: [{ demandeLe: 'desc' }, { sequence: 'desc' }],
    });
    const parInscription = new Map<string, AttestationInscriptionDto>();
    for (const d of documents) {
      if (d.entityId && !parInscription.has(d.entityId)) parInscription.set(d.entityId, versDto(d));
    }
    return parInscription;
  }

  private async peutLire(utilisateur: AuthenticatedUser, document: DocumentPourLecture): Promise<boolean> {
    if (utilisateur.roles.includes(ROLE_LECTURE)) return true;
    if (document.entity !== ENTITE_ATTESTATION_IT || !document.entityId) return false;
    const inscription = await this.prisma.inscriptionCoursSupportIT.findUnique({
      where: { id: document.entityId },
      select: { participantId: true },
    });
    return inscription?.participantId === utilisateur.id;
  }
}
