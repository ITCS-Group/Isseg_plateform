import { ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { Prisma, StatutDemandeDocument, StatutDocumentGenere, TypeDocumentOfficiel } from '@prisma/client';
import { DemandesDocumentsService } from './demandes-documents.service';
import { lireConfigDocumentsOfficiels } from './documents-officiels.config';

const SCOL = { id: 'user-scol', roles: ['SCOLARITE'] };
const ETU = { id: 'user-etu', roles: ['ETUDIANT'] };
const ID = 'dem-1';

const ETUDIANT = {
  id: 'etu-1',
  userId: ETU.id,
  matriculeUnique: 'ISSEG-1',
  utilisateur: { nom: 'Camara', prenom: 'Fatou' },
};

function ligne(over: Record<string, unknown> = {}) {
  return {
    id: ID,
    type: TypeDocumentOfficiel.CERTIFICAT_SCOLARITE,
    anneeId: 'annee-1',
    statut: StatutDemandeDocument.DEPOSEE,
    payante: true,
    deposeParId: ETU.id,
    delivreLe: null,
    version: 1,
    createdAt: new Date('2026-12-01'),
    etudiant: ETUDIANT,
    annee: { libelle: '2026-2027' },
    document: null,
    motifDemande: null,
    complement: null,
    conformeLe: null,
    paiementReference: null,
    paiementDate: null,
    paiementMontant: null,
    paiementConstateLe: null,
    documentId: null,
    genereLe: null,
    remisA: null,
    rejeteLe: null,
    motifRejet: null,
    annuleeLe: null,
    motifAnnulation: null,
    journal: [],
    ...over,
  };
}

describe('DemandesDocumentsService (S-05)', () => {
  // Doubles de Prisma : structure libre, seules les méthodes appelées sont simulées.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let tx: Record<string, any>;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let prisma: Record<string, any>;
  let audit: { record: jest.Mock };
  let notifications: { notifier: jest.Mock };
  let documents: { demander: jest.Mock; revoquer: jest.Mock; enregistrerRegleLecture: jest.Mock };
  let regularite: { checkRegularity: jest.Mock };
  let releves: { demanderPourEtudiant: jest.Mock };

  function service(env: Record<string, string> = {}) {
    return new DemandesDocumentsService(
      prisma as never,
      audit as never,
      notifications as never,
      documents as never,
      regularite as never,
      releves as never,
      lireConfigDocumentsOfficiels(env),
    );
  }

  beforeEach(() => {
    tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      demandeDocument: {
        create: jest.fn().mockResolvedValue({ id: ID }),
        count: jest.fn().mockResolvedValue(0),
        findUnique: jest.fn().mockResolvedValue(ligne()),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      journalDemandeDocument: { create: jest.fn() },
      utilisateur: { findMany: jest.fn().mockResolvedValue([{ id: SCOL.id }]) },
      inscription: {
        findUnique: jest.fn().mockResolvedValue({
          etudiant: { matriculeUnique: 'ISSEG-1', ine: null, dateNaissance: new Date('2003-01-02') },
          classe: {
            libelle: 'L2 A',
            niveau: 'L2',
            filiere: { code: 'SEDU', nom: 'Sciences de l’éducation', departement: { nom: 'FEAE' } },
          },
        }),
      },
    };
    prisma = {
      $transaction: jest.fn((fn: (t: unknown) => unknown) => fn(tx)),
      etudiant: { findUnique: jest.fn().mockResolvedValue(ETUDIANT) },
      inscription: { findUnique: jest.fn().mockResolvedValue({ id: 'ins-1' }) },
      demandeDocument: { findUnique: jest.fn().mockResolvedValue(ligne()) },
      registreNumerotation: { findUnique: jest.fn().mockResolvedValue({ actif: true }) },
    };
    audit = { record: jest.fn() };
    notifications = { notifier: jest.fn() };
    documents = {
      demander: jest.fn().mockResolvedValue({ id: 'doc-1', numero: 'CS-2026-00001' }),
      revoquer: jest.fn().mockResolvedValue(true),
      enregistrerRegleLecture: jest.fn(),
    };
    regularite = { checkRegularity: jest.fn().mockResolvedValue({ isRegular: true }) };
    releves = { demanderPourEtudiant: jest.fn().mockResolvedValue({ documentId: 'rel-1' }) };
  });

  it('enregistre la règle de lecture des attestations et des certificats', () => {
    service().onModuleInit();
    expect(documents.enregistrerRegleLecture.mock.calls.map((c) => c[0])).toEqual([
      'ATTESTATION_V1',
      'CERTIFICAT_SCOLARITE_V1',
    ]);
  });

  describe('dépôt', () => {
    it('étudiant : type payant figé, journal DEPOT, audit sans usage déclaré, Scolarité notifiée', async () => {
      await service().creerPourMoi(
        { type: TypeDocumentOfficiel.ATTESTATION_NIVEAU, anneeId: 'annee-1', motifDemande: 'Concours' },
        ETU,
      );
      expect(tx.demandeDocument.create.mock.calls[0][0].data).toMatchObject({
        payante: true,
        deposeParId: ETU.id,
        journal: { create: { action: 'DEPOT', statutApres: 'DEPOSEE' } },
      });
      expect(JSON.stringify(audit.record.mock.calls[0][1])).not.toMatch(/Concours/);
      expect(notifications.notifier.mock.calls[0][1].destinataireIds).toEqual([SCOL.id]);
    });

    it('type gratuit selon la configuration', async () => {
      await service({ DOCUMENTS_OFFICIELS_TYPES_PAYANTS: 'AUCUN' }).creer(
        { type: TypeDocumentOfficiel.ATTESTATION_NIVEAU, anneeId: 'annee-1', matricule: 'ISSEG-1' },
        SCOL,
      );
      expect(tx.demandeDocument.create.mock.calls[0][0].data.payante).toBe(false);
    });

    it('plafond de demandes en cours (422), inscription absente (422), matricule inconnu (404)', async () => {
      tx.demandeDocument.count.mockResolvedValue(2);
      const s = service({ DOCUMENTS_OFFICIELS_MAX_EN_COURS_ETUDIANT: '2' });
      const contenu = { type: TypeDocumentOfficiel.ATTESTATION_NIVEAU, anneeId: 'annee-1' };
      await expect(s.creerPourMoi(contenu, ETU)).rejects.toBeInstanceOf(UnprocessableEntityException);
      prisma.inscription.findUnique.mockResolvedValue(null);
      await expect(s.creerPourMoi(contenu, ETU)).rejects.toBeInstanceOf(UnprocessableEntityException);
      prisma.etudiant.findUnique.mockResolvedValue(null);
      await expect(s.creer({ ...contenu, matricule: 'X' }, SCOL)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('instruction', () => {
    it('conformité : version et statut contrôlés', async () => {
      await service().constaterConformite(ID, { version: 1, complement: 'Soutenu le 12/07/2026' }, SCOL);
      expect(tx.demandeDocument.updateMany.mock.calls[0][0]).toMatchObject({
        where: { id: ID, version: 1 },
        data: { statut: 'CONFORME', complement: 'Soutenu le 12/07/2026' },
      });
      await expect(service().constaterConformite(ID, { version: 2 }, SCOL)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('paiement : refusé pour un type gratuit et pour un reçu déjà utilisé', async () => {
      tx.demandeDocument.findUnique.mockResolvedValueOnce(ligne({ statut: 'CONFORME', payante: false }));
      const dto = { version: 1, referenceRecu: 'Q-1', datePaiement: '2026-12-20' };
      await expect(service().constaterPaiement(ID, dto, SCOL)).rejects.toThrow(/pas payant/);
      tx.demandeDocument.findUnique
        .mockResolvedValueOnce(ligne({ statut: 'CONFORME' }))
        .mockResolvedValueOnce({ id: 'autre' });
      await expect(service().constaterPaiement(ID, dto, SCOL)).rejects.toThrow(/déjà rattaché/);
      prisma.$transaction.mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('unique', { code: 'P2002', clientVersion: 'x' }),
      );
      await expect(service().constaterPaiement(ID, dto, SCOL)).rejects.toThrow(/déjà rattaché/);
    });

    it('génération : demande payante non payée refusée, étudiant non régulier refusé', async () => {
      prisma.demandeDocument.findUnique.mockResolvedValueOnce(ligne({ statut: 'CONFORME' }));
      await expect(service().generer(ID, { version: 1 }, SCOL)).rejects.toThrow(/constater le paiement/);
      prisma.demandeDocument.findUnique.mockResolvedValueOnce(ligne({ statut: 'PAIEMENT_CONSTATE' }));
      regularite.checkRegularity.mockResolvedValueOnce({ isRegular: false, reason: 'Aucune inscription' });
      await expect(service().generer(ID, { version: 1 }, SCOL)).rejects.toThrow(/pas régulier/);
      expect(documents.demander).not.toHaveBeenCalled();
    });

    it('génération : document du socle dans la transaction, données figées', async () => {
      const prete = ligne({ statut: 'PAIEMENT_CONSTATE' });
      prisma.demandeDocument.findUnique.mockResolvedValue(prete);
      tx.demandeDocument.findUnique.mockResolvedValue(prete);
      await service().generer(ID, { version: 1 }, SCOL);
      expect(documents.demander).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({
          registre: 'CERTIFICATS_SCOLARITE',
          modele: 'CERTIFICAT_SCOLARITE_V1',
          entity: 'DemandeDocument',
          entityId: ID,
          demandeurId: SCOL.id,
          donnees: expect.objectContaining({
            libelle: 'Certificat de scolarité',
            anneeUniversitaire: '2026-2027',
            filiere: { code: 'SEDU', nom: 'Sciences de l’éducation' },
          }),
        }),
      );
      expect(tx.demandeDocument.updateMany.mock.calls[0][0]).toMatchObject({
        where: { id: ID, version: 1, documentId: null },
        data: { documentId: 'doc-1' },
      });
      expect(releves.demanderPourEtudiant).not.toHaveBeenCalled();
    });

    it('génération du relevé : demandée à N-08, aucun document du socle', async () => {
      const prete = ligne({ statut: 'PAIEMENT_CONSTATE', type: 'RELEVE_EXTRAIT_ANNUEL' });
      prisma.demandeDocument.findUnique.mockResolvedValue(prete);
      tx.demandeDocument.findUnique.mockResolvedValue(prete);
      await service().generer(ID, { version: 1 }, SCOL);
      expect(releves.demanderPourEtudiant).toHaveBeenCalledWith('etu-1', 'annee-1', SCOL);
      expect(documents.demander).not.toHaveBeenCalled();
      expect(tx.demandeDocument.updateMany.mock.calls[0][0].data.documentId).toBe('rel-1');
    });

    it('génération : registre absent → 409', async () => {
      prisma.demandeDocument.findUnique.mockResolvedValue(ligne({ statut: 'PAIEMENT_CONSTATE' }));
      prisma.registreNumerotation.findUnique.mockResolvedValue(null);
      await expect(service().generer(ID, { version: 1 }, SCOL)).rejects.toThrow(/CERTIFICATS_SCOLARITE/);
    });

    it('document révoqué avant délivrance : délivrance refusée, nouvelle génération possible', async () => {
      const revoquee = ligne({
        statut: 'PAIEMENT_CONSTATE',
        documentId: 'doc-0',
        document: {
          id: 'doc-0',
          numero: 'CS-1',
          statut: StatutDocumentGenere.GENERE,
          fichierId: 'f-1',
          revoqueLe: new Date('2026-12-02'),
        },
      });
      prisma.demandeDocument.findUnique.mockResolvedValue(revoquee);
      tx.demandeDocument.findUnique.mockResolvedValue(revoquee);
      await expect(service().delivrer(ID, { version: 1, remisA: 'Titulaire' }, SCOL)).rejects.toThrow(
        /révoqué/,
      );
      expect(tx.demandeDocument.updateMany).not.toHaveBeenCalled();

      await service().generer(ID, { version: 1 }, SCOL);
      expect(tx.demandeDocument.updateMany.mock.calls[0][0]).toMatchObject({
        where: { id: ID, version: 1, documentId: 'doc-0' },
        data: { documentId: 'doc-1' },
      });
    });

    it('délivrance : PDF archivé exigé', async () => {
      const generee = (statut: StatutDocumentGenere) =>
        ligne({
          statut: 'PAIEMENT_CONSTATE',
          documentId: 'doc-1',
          document: { id: 'doc-1', numero: 'CS-1', statut, fichierId: null },
        });
      tx.demandeDocument.findUnique.mockResolvedValueOnce(generee(StatutDocumentGenere.DEMANDE));
      await expect(service().delivrer(ID, { version: 1, remisA: 'Titulaire' }, SCOL)).rejects.toThrow(
        /pas archivé/,
      );
      tx.demandeDocument.findUnique.mockResolvedValueOnce(generee(StatutDocumentGenere.GENERE));
      await service().delivrer(ID, { version: 1, remisA: 'Titulaire' }, SCOL);
      expect(tx.demandeDocument.updateMany.mock.calls[0][0].data).toMatchObject({
        statut: 'DELIVREE',
        remisA: 'Titulaire',
      });
      expect(tx.journalDemandeDocument.create.mock.calls[0][0].data).toMatchObject({
        action: 'DELIVRANCE',
        acteurId: SCOL.id,
        motif: 'Remis à : Titulaire',
      });
    });

    it('annulation : document révoqué, reçu libéré, étudiant notifié, journal motivé', async () => {
      tx.demandeDocument.findUnique.mockResolvedValue(
        ligne({
          statut: 'DELIVREE',
          documentId: 'doc-1',
          document: { id: 'doc-1', numero: 'CS-1', statut: 'GENERE', fichierId: 'f-1', revoqueLe: null },
        }),
      );
      await service().annuler(ID, { version: 1, motif: 'Identité erronée' }, SCOL);
      expect(tx.demandeDocument.updateMany.mock.calls[0][0]).toMatchObject({
        where: { id: ID, version: 1 },
        data: {
          statut: 'ANNULEE',
          annuleeLe: expect.any(Date),
          motifAnnulation: 'Identité erronée',
          paiementReferenceEnVigueur: null,
        },
      });
      expect(documents.revoquer).toHaveBeenCalledWith(tx, {
        documentId: 'doc-1',
        motif: 'Annulation : Identité erronée',
        acteurId: SCOL.id,
      });
      expect(tx.journalDemandeDocument.create.mock.calls[0][0].data).toMatchObject({
        action: 'ANNULATION',
        statutAvant: 'DELIVREE',
        motif: 'Identité erronée',
      });
      expect(JSON.stringify(audit.record.mock.calls)).not.toContain('Identité erronée');
      expect(notifications.notifier).toHaveBeenCalledWith(
        tx,
        expect.objectContaining({ destinataireIds: ['user-etu'], message: expect.stringContaining('CS-1') }),
        SCOL.id,
      );
    });

    it('annulation refusée : sans document, relevé encore valide, demande terminée autrement', async () => {
      const annuler = () => service().annuler(ID, { version: 1, motif: 'Erreur' }, SCOL);
      tx.demandeDocument.findUnique.mockResolvedValueOnce(ligne({ statut: 'CONFORME' }));
      await expect(annuler()).rejects.toThrow(/se rejette/);
      const releve = (revoqueLe: Date | null) =>
        ligne({
          statut: 'DELIVREE',
          type: 'RELEVE_EXTRAIT_ANNUEL',
          documentId: 'rel-1',
          document: { id: 'rel-1', numero: 'RN-1', statut: 'GENERE', fichierId: 'f-1', revoqueLe },
        });
      tx.demandeDocument.findUnique.mockResolvedValueOnce(releve(null));
      await expect(annuler()).rejects.toThrow(/autres demandes/);
      for (const statut of ['DEPOSEE', 'REJETEE', 'ANNULEE']) {
        tx.demandeDocument.findUnique.mockResolvedValueOnce(ligne({ statut }));
        await expect(annuler()).rejects.toThrow(/ne peut pas être annulée/);
      }
      expect(documents.revoquer).not.toHaveBeenCalled();
      expect(tx.demandeDocument.updateMany).not.toHaveBeenCalled();

      tx.demandeDocument.findUnique.mockResolvedValueOnce(releve(new Date()));
      await annuler();
      expect(tx.demandeDocument.updateMany).toHaveBeenCalledTimes(1);
    });

    it('rejet : impossible une fois le document numéroté ; libère le reçu sinon', async () => {
      tx.demandeDocument.findUnique.mockResolvedValueOnce(ligne({ statut: 'CONFORME', documentId: 'doc-1' }));
      await expect(service().rejeter(ID, { version: 1, motif: 'Erreur' }, SCOL)).rejects.toThrow(/numéroté/);
      await service().rejeter(ID, { version: 1, motif: 'Pièce manquante' }, SCOL);
      expect(tx.demandeDocument.updateMany.mock.calls[0][0].data).toMatchObject({
        statut: 'REJETEE',
        motifRejet: 'Pièce manquante',
        paiementReferenceEnVigueur: null,
      });
    });
  });

  describe('lecture', () => {
    it('détail : agent ou étudiant concerné ; 404 pour un autre compte', async () => {
      await expect(service().detail(ID, ETU)).resolves.toMatchObject({ id: ID, parEtudiant: true });
      await expect(service().detail(ID, SCOL)).resolves.toMatchObject({ id: ID });
      await expect(service().detail(ID, { id: 'autre', roles: ['ETUDIANT'] })).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('PDF : l’étudiant seulement une fois délivré', async () => {
      const doc = {
        id: 'doc-1',
        modele: 'ATTESTATION_V1',
        entity: 'DemandeDocument',
        entityId: ID,
        demandeurId: 'x',
      };
      prisma.demandeDocument.findUnique.mockResolvedValueOnce({
        statut: 'PAIEMENT_CONSTATE',
        documentId: 'doc-1',
        etudiant: { userId: ETU.id },
      });
      await expect(service().peutLireDocument(ETU, doc)).resolves.toBe(false);
      prisma.demandeDocument.findUnique.mockResolvedValueOnce({
        statut: 'DELIVREE',
        documentId: 'doc-1',
        etudiant: { userId: ETU.id },
      });
      await expect(service().peutLireDocument(ETU, doc)).resolves.toBe(true);
      await expect(service().peutLireDocument(SCOL, doc)).resolves.toBe(true);
      await expect(service().peutLireDocument({ id: 'x', roles: ['ENSEIGNANT'] }, doc)).resolves.toBe(false);
    });
  });
});
