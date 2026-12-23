import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { StatutDocumentGenere } from '@prisma/client';
import { AuditService } from '../common/audit/audit.service';
import { PrismaService } from '../database/prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import type { FichierRecu } from '../storage/storage.types';
import type { ContenuDocumentDto } from './dto/interne.dto';

/** Résultat d'un dépôt ou d'un signalement : l'état final du document. */
export interface EtatDocument {
  id: string;
  numero: string;
  statut: StatutDocumentGenere;
  sha256: string | null;
  fichierId: string | null;
  /** Faux si l'appel n'a rien changé (déjà fait : rejeu d'une tentative). */
  modifie: boolean;
}

/**
 * Document déjà généré avec ce même contenu : le dépôt est un rejeu, l'issue
 * est acquise (null si le document n'est pas généré).
 */
function etatSiDejaGenere(
  id: string,
  document: { numero: string; statut: StatutDocumentGenere; sha256: string | null; fichierId: string | null },
  sha256: string,
): EtatDocument | null {
  if (document.statut !== StatutDocumentGenere.GENERE) return null;
  if (document.sha256 !== sha256) {
    throw new ConflictException(`Document ${id} déjà généré avec un autre contenu`);
  }
  return {
    id,
    numero: document.numero,
    statut: document.statut,
    sha256: document.sha256,
    fichierId: document.fichierId,
    modifie: false,
  };
}

/** Origine des transitions faites par le worker, dans l'audit (pas d'acteur humain). */
const ORIGINE_WORKER = 'WORKER_DOCUMENTS';

/**
 * Échanges avec le worker de génération PDF (B-06a/B-06b), par les routes
 * internes protégées par `JetonServiceGuard`.
 *
 * **Idempotence** : le worker n'a pas accès à la base (principe B-05a), il ne
 * peut donc pas tenir de registre `ProcessedJob`. Elle repose ici sur la
 * machine d'états du document : seules les transitions `DEMANDE → GENERE` et
 * `DEMANDE → ECHEC` existent, faites par une mise à jour conditionnelle
 * (`WHERE statut = 'DEMANDE'`). Un rejeu (job relancé par BullMQ après une
 * coupure réseau, deux workers sur le même job) aboutit au même état final
 * sans second effet : un dépôt déjà pris en compte avec la même empreinte
 * répond 200 sans rien écrire, un dépôt concurrent perdant est annulé (son
 * contenu supprimé du stockage).
 */
@Injectable()
export class DocumentsInterneService {
  private readonly logger = new Logger(DocumentsInterneService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
  ) {}

  /**
   * Contenu à mettre en page. Les données ne sont renvoyées que pour un
   * document encore à générer : un document `GENERE` ou `ECHEC` n'a plus rien
   * à produire (le worker termine alors le job sans rien faire).
   */
  async contenu(id: string): Promise<ContenuDocumentDto> {
    const document = await this.prisma.documentGenere.findUnique({
      where: { id },
      select: {
        id: true,
        numero: true,
        modele: true,
        statut: true,
        jetonVerification: true,
        demandeLe: true,
        donnees: true,
      },
    });
    if (!document) throw new NotFoundException(`Document ${id} introuvable`);
    const aGenerer = document.statut === StatutDocumentGenere.DEMANDE;
    return {
      ...document,
      donnees: aGenerer ? (document.donnees as Record<string, unknown>) : null,
    };
  }

  /**
   * Reçoit le PDF produit par le worker : contrôle de l'empreinte déclarée,
   * archivage par le stockage (B-04) et passage `DEMANDE → GENERE` dans la
   * MÊME transaction que la ligne du fichier, avec l'audit `UPDATE`.
   */
  async deposerFichier(
    id: string,
    fichier: FichierRecu | undefined,
    sha256Declare: string,
  ): Promise<EtatDocument> {
    if (!fichier?.buffer) {
      throw new BadRequestException('Aucun fichier reçu (champ multipart « fichier »)');
    }
    const sha256 = createHash('sha256').update(fichier.buffer).digest('hex');
    if (sha256 !== sha256Declare) {
      // Contenu altéré en transit : le worker réessaiera.
      throw new BadRequestException("L'empreinte du fichier reçu ne correspond pas à l'empreinte déclarée");
    }

    const document = await this.prisma.documentGenere.findUnique({
      where: { id },
      select: { numero: true, statut: true, demandeurId: true, sha256: true, fichierId: true },
    });
    if (!document) throw new NotFoundException(`Document ${id} introuvable`);

    const dejaFait = etatSiDejaGenere(id, document, sha256);
    if (dejaFait) return dejaFait;
    if (document.statut !== StatutDocumentGenere.DEMANDE) {
      throw new ConflictException(`Document ${id} : aucun PDF attendu (statut ${document.statut})`);
    }

    try {
      const { fichier: archive } = await this.storage.archiver(
        fichier.buffer,
        {
          typeMime: 'application/pdf',
          nomOriginal: `${document.numero}.pdf`,
          deposeParId: document.demandeurId,
          entity: 'DocumentGenere',
          entityId: id,
        },
        async (tx, cree) => {
          const genereLe = new Date();
          const { count } = await tx.documentGenere.updateMany({
            where: { id, statut: StatutDocumentGenere.DEMANDE },
            data: { statut: StatutDocumentGenere.GENERE, sha256, fichierId: cree.id, genereLe },
          });
          if (count === 0) {
            throw new ConflictException(`Le document ${id} a changé de statut entre-temps`);
          }
          await this.audit.record(tx, {
            action: 'UPDATE',
            entity: 'DocumentGenere',
            entityId: id,
            actorId: null,
            details: {
              origine: ORIGINE_WORKER,
              numero: document.numero,
              de: StatutDocumentGenere.DEMANDE,
              vers: StatutDocumentGenere.GENERE,
              sha256,
              fichierId: cree.id,
            },
          });
        },
      );
      this.logger.log(`Document ${document.numero} généré et archivé (fichier ${archive.id})`);
      return {
        id,
        numero: document.numero,
        statut: StatutDocumentGenere.GENERE,
        sha256,
        fichierId: archive.id,
        modifie: true,
      };
    } catch (erreur) {
      // Dépôt concurrent du même PDF (deux exécutions du même job) : celui
      // qui a perdu a été annulé par la transaction, l'issue est acquise.
      if (erreur instanceof ConflictException) {
        const apres = await this.prisma.documentGenere.findUnique({
          where: { id },
          select: { numero: true, statut: true, sha256: true, fichierId: true },
        });
        const acquise = apres && etatSiDejaGenere(id, apres, sha256);
        if (acquise) return acquise;
      }
      throw erreur;
    }
  }

  /**
   * Échec définitif signalé par le worker (modèle inconnu, données invalides,
   * tentatives épuisées) : `DEMANDE → ECHEC` avec motif, audité. Un document
   * déjà en échec répond sans rien changer ; un document généré ne peut plus
   * échouer (409).
   */
  async signalerEchec(id: string, motif: string): Promise<EtatDocument> {
    // Motif rendu sur une ligne (journaux, audit) : caractères de contrôle retirés.
    // eslint-disable-next-line no-control-regex
    const motifPropre = motif.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 500);
    if (!motifPropre) throw new BadRequestException('Motif vide');

    return this.prisma.$transaction(
      async (tx) => {
        const document = await tx.documentGenere.findUnique({
          where: { id },
          select: { numero: true, statut: true, sha256: true, fichierId: true },
        });
        if (!document) throw new NotFoundException(`Document ${id} introuvable`);
        const etat = { id, numero: document.numero, sha256: document.sha256, fichierId: document.fichierId };
        if (document.statut === StatutDocumentGenere.ECHEC) {
          return { ...etat, statut: document.statut, modifie: false };
        }
        if (document.statut === StatutDocumentGenere.GENERE) {
          throw new ConflictException(`Document ${id} déjà généré : il ne peut plus échouer`);
        }

        const { count } = await tx.documentGenere.updateMany({
          where: { id, statut: StatutDocumentGenere.DEMANDE },
          data: { statut: StatutDocumentGenere.ECHEC, motifEchec: motifPropre },
        });
        if (count === 0) {
          throw new ConflictException(`Le document ${id} a changé de statut entre-temps`);
        }
        await this.audit.record(tx, {
          action: 'UPDATE',
          entity: 'DocumentGenere',
          entityId: id,
          actorId: null,
          details: {
            origine: ORIGINE_WORKER,
            numero: document.numero,
            de: StatutDocumentGenere.DEMANDE,
            vers: StatutDocumentGenere.ECHEC,
            motif: motifPropre,
          },
        });
        this.logger.warn(`Document ${document.numero} en échec de génération`);
        return { ...etat, statut: StatutDocumentGenere.ECHEC, modifie: true };
      },
      { timeout: 10_000, maxWait: 5_000 },
    );
  }
}
