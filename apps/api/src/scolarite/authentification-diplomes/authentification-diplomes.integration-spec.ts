import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../../test/prisma-test-client';
import { AuditService } from '../../common/audit/audit.service';
import { DocumentsInterneService } from '../../documents/documents-interne.service';
import { DocumentsService } from '../../documents/documents.service';
import { NumerotationService } from '../../documents/numerotation.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { OutboxService } from '../../outbox/outbox.service';
import { lireConfigStockage } from '../../storage/storage.config';
import { creerPilotesDisponibles } from '../../storage/storage.module';
import { StorageService } from '../../storage/storage.service';
import { DiplomesService } from '../documents-officiels/diplomes.service';
import { lireConfigDocumentsOfficiels } from '../documents-officiels/documents-officiels.config';
import { lireConfigAuthentificationDiplomes } from './authentification-diplomes.config';
import { AuthentificationDiplomesService } from './authentification-diplomes.service';

/**
 * Authentification des diplômes (S-08) sur une vraie base, avec des diplômes
 * réellement élaborés, signés et délivrés par S-05.
 */

let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;
const PAGE = { page: 1, limit: 20 };
const PDF = Buffer.from('%PDF-1.7\nDiplôme de test S-08\n%%EOF\n', 'latin1');
const SHA = createHash('sha256').update(PDF).digest('hex');
const recu = () => ({ originalname: 'x.pdf', mimetype: 'application/pdf', size: PDF.length, buffer: PDF });
const INTITULE = 'Licence professionnelle en Sciences de l’Éducation';

type Compte = { id: string; roles: string[] };

let prisma: PrismaClient;
let repertoire: string;
let storage: StorageService;
let documents: DocumentsService;
let interne: DocumentsInterneService;
let diplomes: DiplomesService;
let authentifications: AuthentificationDiplomesService;

async function compte(roles: string[], nom = 'N', prenom = 'P'): Promise<Compte> {
  const user = await prisma.utilisateur.create({
    data: { nom, prenom, email: uid('u') + '@t.local', motDePasseHash: 'x' },
  });
  for (const nomRole of roles) {
    const role = await prisma.role.upsert({ where: { nomRole }, update: {}, create: { nomRole } });
    await prisma.utilisateurRole.create({ data: { utilisateurId: user.id, roleId: role.id } });
  }
  return { id: user.id, roles };
}

/** Diplôme signé par la direction, délivré par défaut. */
async function scenario(options: { delivre?: boolean } = {}) {
  const scolarite = await compte(['SCOLARITE'], 'Scol');
  const dg = await compte(['DIRECTEUR_GENERAL'], 'Directeur');
  const chef = await compte(['CHEF_DEPARTEMENT'], 'Chef');
  const fiche = await prisma.personnel.create({
    data: {
      userId: chef.id,
      matricule: uid('MAT'),
      poste: 'Chef de département',
      dateEmbauche: new Date(Date.UTC(2020, 0, 1)),
    },
  });
  const departement = await prisma.departement.create({
    data: { code: uid('D'), nom: 'Département de test', description: 'd', directeurId: fiche.id },
  });
  const filiere = await prisma.filiere.create({
    data: { code: uid('F'), nom: 'Sciences de test', departementId: departement.id },
  });
  const classe = await prisma.classe.create({
    data: { codeClasse: uid('C'), libelle: 'L3 A', niveau: 'L3', filiereId: filiere.id },
  });
  const annee = await prisma.anneeUniversitaire.create({
    data: {
      libelle: uid('AU'),
      dateDebut: new Date(Date.UTC(2026, 8, 1)),
      dateFin: new Date(Date.UTC(2027, 5, 1)),
      estActive: true,
    },
  });
  const etudiantCompte = await compte(['ETUDIANT'], 'Camara', 'Saïdou');
  const matricule = uid('ISSEG');
  const etudiant = await prisma.etudiant.create({
    data: {
      userId: etudiantCompte.id,
      matriculeUnique: matricule,
      dateNaissance: new Date(Date.UTC(2003, 0, 2)),
    },
  });
  await prisma.inscription.create({
    data: { etudiantId: etudiant.id, classeId: classe.id, anneeId: annee.id },
  });
  await prisma.registreNumerotation.create({
    data: { code: 'DIPLOMES', libelle: 'DIPLOMES', prefixe: 'DIP' },
  });

  const { id } = await diplomes.elaborer(
    { matricule, anneeId: annee.id, intitule: INTITULE, mention: 'Bien' },
    scolarite,
  );
  await diplomes.signerDepartement(id, { version: 1 }, chef);
  const signe = await diplomes.signerDirection(id, { version: 2 }, dg);
  const documentId = signe.document?.id as string;
  const numero = signe.document?.numero as string;
  await interne.deposerFichier(documentId, recu(), SHA);
  if (options.delivre !== false) {
    await diplomes.delivrer(id, { version: 3, remisA: 'Le titulaire' }, scolarite);
  }
  const presente = {
    demandeur: 'Société X',
    referenceDemande: 'L-12',
    numero,
    nom: 'CAMARA',
    prenom: 'Saidou',
    dateNaissance: '2003-01-02',
    intitule: "Licence professionnelle en sciences de l'éducation",
    mention: 'Bien',
    anneeUniversitaire: annee.libelle,
  };
  return { scolarite, dg, etudiantCompte, diplomeId: id, documentId, numero, presente };
}

beforeAll(() => {
  prisma = createTestPrisma();
  repertoire = mkdtempSync(join(tmpdir(), 'isseg-s08-'));
  const configStockage = lireConfigStockage({ STORAGE_DRIVER: 'local', STORAGE_LOCAL_DIR: repertoire });
  const audit = new AuditService();
  storage = new StorageService(
    prisma as never,
    audit,
    creerPilotesDisponibles(configStockage),
    configStockage,
  );
  documents = new DocumentsService(
    prisma as never,
    audit,
    new OutboxService(),
    new NumerotationService(),
    storage,
  );
  documents.onModuleInit();
  interne = new DocumentsInterneService(prisma as never, audit, storage);
  diplomes = new DiplomesService(
    prisma as never,
    audit,
    new NotificationsService(prisma as never, audit),
    documents,
    lireConfigDocumentsOfficiels({}),
  );
  diplomes.onModuleInit();
  authentifications = new AuthentificationDiplomesService(
    prisma as never,
    audit,
    storage,
    lireConfigAuthentificationDiplomes({}),
  );
  authentifications.onModuleInit();
});

afterAll(async () => {
  await prisma.$disconnect();
  rmSync(repertoire, { recursive: true, force: true });
});

beforeEach(async () => {
  await truncateAll(prisma);
});

describe('Authentification des diplômes (S-08)', () => {
  it('authentique : retrouvé par son numéro, comparaison figée, conclusion définitive et unique', async () => {
    const s = await scenario();
    const d = await authentifications.creer(s.presente, s.scolarite);
    expect(d).toMatchObject({ statut: 'DEPOSEE', dateNaissance: '2003-01-02', version: 1 });
    const { comparaison } = await authentifications.comparaison(d.id, undefined, s.scolarite);
    expect(comparaison).toMatchObject({
      diplomeId: s.diplomeId,
      numero: s.numero,
      statutDiplome: 'DELIVRE',
      revoqueLe: null,
    });
    expect(comparaison?.champs.every((c) => c.concorde)).toBe(true);

    const dto = { version: 1, resultat: 'AUTHENTIQUE' as const, diplomeId: s.diplomeId };
    const resultats = await Promise.allSettled([
      authentifications.conclure(d.id, dto, s.scolarite),
      authentifications.conclure(d.id, dto, s.scolarite),
    ]);
    expect(resultats.filter((r) => r.status === 'fulfilled')).toHaveLength(1);

    // Une annulation postérieure ne réécrit pas la conclusion figée.
    await diplomes.annuler(s.diplomeId, { version: 4, motif: 'Erreur' }, s.scolarite);
    const relu = await authentifications.detail(d.id);
    expect(relu).toMatchObject({
      statut: 'CONCLUE',
      resultat: 'AUTHENTIQUE',
      motif: null,
      version: 2,
      comparaison: { statutDiplome: 'DELIVRE', revoqueLe: null },
    });
    expect(relu.journal.map((j) => j.action)).toEqual(['DEPOT', 'CONCLUSION']);
    await expect(
      authentifications.classer(d.id, { version: 2, motif: 'Trop tard' }, s.scolarite),
    ).rejects.toBeInstanceOf(ConflictException);

    const traces = await prisma.auditLog.findMany({ where: { entityId: d.id } });
    expect(traces.map((t) => t.action).sort()).toEqual(['CREATE', 'READ', 'UPDATE']);
    expect(JSON.stringify(traces)).not.toMatch(/camara|Société X/i);
  });

  it('falsifié : écarts signalés, motif exigé puis absent de l’audit ; recherche et filtres', async () => {
    const s = await scenario();
    const d = await authentifications.creer({ ...s.presente, mention: 'Très bien' }, s.scolarite);
    const dto = { version: 1, resultat: 'FALSIFIE' as const, diplomeId: s.diplomeId };
    await expect(authentifications.conclure(d.id, dto, s.scolarite)).rejects.toThrow(/mention/);
    const conclue = await authentifications.conclure(
      d.id,
      { ...dto, motif: 'Mention surchargée' },
      s.scolarite,
    );
    expect(conclue.comparaison?.champs.filter((c) => c.concorde === false)).toEqual([
      { champ: 'mention', presente: 'Très bien', delivre: 'Bien', concorde: false },
    ]);
    expect(JSON.stringify(await prisma.auditLog.findMany({ where: { entityId: d.id } }))).not.toContain(
      'surchargée',
    );
    expect((await authentifications.lister({ ...PAGE, resultat: 'FALSIFIE', q: 'camara' })).meta.total).toBe(
      1,
    );
    expect((await authentifications.lister({ ...PAGE, statut: 'DEPOSEE' })).meta.total).toBe(0);
  });

  it('diplôme signé mais non délivré, puis annulé : jamais authentique ; classement sans suite', async () => {
    const s = await scenario({ delivre: false });
    const d = await authentifications.creer(s.presente, s.scolarite);
    const dto = {
      version: 1,
      resultat: 'AUTHENTIQUE' as const,
      diplomeId: s.diplomeId,
      motif: 'Conforme',
    };
    await expect(authentifications.conclure(d.id, dto, s.scolarite)).rejects.toThrow(/pas été délivré/);
    await diplomes.annuler(s.diplomeId, { version: 3, motif: 'Erreur' }, s.scolarite);
    await expect(authentifications.conclure(d.id, dto, s.scolarite)).rejects.toThrow(/annulé ou révoqué/);
    await expect(
      authentifications.classer(d.id, { version: 1, motif: 'Diplôme annulé' }, s.scolarite),
    ).resolves.toMatchObject({ statut: 'SANS_SUITE', resultat: null, motif: 'Diplôme annulé' });
  });

  it('numéro inconnu : candidats de même nom ; faux sans origine ; ancien diplôme au registre papier', async () => {
    const s = await scenario();
    const faux = await authentifications.creer({ ...s.presente, numero: 'DIP-1999-9' }, s.scolarite);
    // Nom saisi en capitales ; le prénom est celui de la fiche (accents compris).
    const accent = await authentifications.creer(
      { ...s.presente, numero: undefined, prenom: 'saïdou' },
      s.scolarite,
    );
    const { comparaison, candidats } = await authentifications.comparaison(accent.id, undefined, s.scolarite);
    expect(comparaison).toBeNull();
    expect(candidats).toEqual([expect.objectContaining({ diplomeId: s.diplomeId, numero: s.numero })]);
    await expect(
      authentifications.conclure(
        faux.id,
        { version: 1, resultat: 'FAUX', motif: 'Numéro inconnu du registre' },
        s.scolarite,
      ),
    ).resolves.toMatchObject({ resultat: 'FAUX', diplomeId: null, comparaison: null });
    await expect(
      authentifications.conclure(
        accent.id,
        { version: 1, resultat: 'AUTHENTIQUE', referenceArchive: 'Registre 2009, folio 12' },
        s.scolarite,
      ),
    ).resolves.toMatchObject({ resultat: 'AUTHENTIQUE', referenceArchive: 'Registre 2009, folio 12' });
  });

  it('scan : joint une fois, comparé au PDF archivé, lu par les rôles de lecture seulement', async () => {
    const s = await scenario();
    const d = await authentifications.creer(s.presente, s.scolarite);
    const autre = await authentifications.creer(s.presente, s.scolarite);
    const cible = { entity: 'DemandeAuthentification', entityId: d.id };
    const fichier = await storage.deposer(recu(), cible, s.scolarite as never);
    await expect(storage.trouver(fichier.id, s.dg as never)).rejects.toBeInstanceOf(NotFoundException);
    const scan = { version: 1, fichierId: fichier.id };
    await expect(authentifications.joindreScan(autre.id, scan, s.scolarite)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    await expect(authentifications.joindreScan(d.id, scan, s.scolarite)).resolves.toMatchObject({
      fichierId: fichier.id,
      version: 2,
    });
    await expect(
      authentifications.joindreScan(d.id, { ...scan, version: 2 }, s.scolarite),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(storage.trouver(fichier.id, s.dg as never)).resolves.toMatchObject({ id: fichier.id });
    await expect(storage.trouver(fichier.id, s.etudiantCompte as never)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    const { comparaison } = await authentifications.comparaison(d.id, s.diplomeId, s.scolarite);
    expect(comparaison?.fichierIdentique).toBe(true);
  });

  it('contraintes en base : clôture, origine et comparaison incohérentes refusées', async () => {
    const s = await scenario();
    const { id } = await authentifications.creer(s.presente, s.scolarite);
    const close = { closeLe: new Date(), closeParId: s.scolarite.id };
    const refus = (data: object, contrainte: RegExp) =>
      expect(prisma.demandeAuthentification.update({ where: { id }, data })).rejects.toThrow(contrainte);
    await refus({ motif: 'x' }, /statut_check/);
    await refus({ statut: 'CONCLUE', ...close }, /statut_check/);
    await refus({ statut: 'CONCLUE', resultat: 'FAUX', ...close }, /statut_check/);
    await refus({ statut: 'SANS_SUITE', ...close }, /statut_check/);
    await refus({ statut: 'CONCLUE', resultat: 'AUTHENTIQUE', ...close }, /origine_check/);
    await refus({ referenceArchive: 'R' }, /origine_check/);
    await refus(
      { statut: 'CONCLUE', resultat: 'AUTHENTIQUE', diplomeId: s.diplomeId, ...close },
      /comparaison_check/,
    );
    await refus({ version: 0 }, /version_check/);
  });
});
