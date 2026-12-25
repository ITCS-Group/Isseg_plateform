import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ConflictException, NotFoundException } from '@nestjs/common';
import {
  EtapeCircuitNotes,
  ModeArrondi,
  PrismaClient,
  RegleRattrapage,
  SessionNotes,
  StatutValidation,
  TraitementNoteManquante,
  TypeEpreuve,
} from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../../test/prisma-test-client';
import { CONFIG_REGULARITE_TEST, constaterPaiementTest } from '../../../test/regularite-test';
import { PerimetreService } from '../../academic/perimetre/perimetre.service';
import { AuditService } from '../../common/audit/audit.service';
import { DocumentsService } from '../../documents/documents.service';
import { NumerotationService } from '../../documents/numerotation.service';
import { OutboxService } from '../../outbox/outbox.service';
import { RegularityService } from '../../scolarite/regularity/regularity.service';
import { lireConfigStockage } from '../../storage/storage.config';
import { creerPilotesDisponibles } from '../../storage/storage.module';
import { StorageService } from '../../storage/storage.service';
import { ParametresCalculService } from '../resultats-annuels/parametres-calcul.service';
import { ResultatsAnnuelsService } from '../resultats-annuels/resultats-annuels.service';
import { MODELE_RELEVE_NOTES } from './donnees-releve';
import { RelevesNotesService } from './releves-notes.service';

/**
 * Relevés de notes (N-08) sur une vraie base : résultats N-07, conditions de
 * clôture (N-05, N-06), régularité, numérotation et document B-06, règle de
 * lecture, relevé rectificatif.
 */

let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;
const JOUR_MS = 24 * 60 * 60 * 1000;
const PAGE = { page: 1, limit: 20 };

let prisma: PrismaClient;
let repertoire: string;
let parametres: ParametresCalculService;
let documents: DocumentsService;
let releves: RelevesNotesService;

type Compte = { id: string; roles: string[] };

async function compte(roles: string[], nom = 'N'): Promise<Compte> {
  const user = await prisma.utilisateur.create({
    data: { nom, prenom: 'P', email: uid('u') + '@t.local', motDePasseHash: 'x' },
  });
  for (const nomRole of roles) {
    const role = await prisma.role.upsert({ where: { nomRole }, update: {}, create: { nomRole } });
    await prisma.utilisateurRole.create({ data: { utilisateurId: user.id, roleId: role.id } });
  }
  return { id: user.id, roles };
}

async function fiche(userId: string) {
  return prisma.personnel.create({
    data: { userId, matricule: uid('MAT'), poste: 'Poste', dateEmbauche: new Date(Date.UTC(2020, 0, 1)) },
  });
}

/**
 * Une classe, deux cours publiés il y a 30 jours (période de réclamation de
 * 15 jours écoulée) : C1 (CC + EXAMEN, coefficient 2, 6 crédits) et C2
 * (EXAMEN, coefficient 1, 4 crédits). Alpha (12/15 et 13), régulier.
 */
async function scenario(options: { regulier?: boolean; matricule?: boolean } = {}) {
  const dga = await compte(['DGA_ETUDES']);
  const scolarite = await compte(['SCOLARITE']);
  const titulaire = await compte(['ENSEIGNANT']);
  const ficheTitulaire = await fiche(titulaire.id);
  const filiere = await prisma.filiere.create({ data: { code: uid('F'), nom: 'Sciences de test' } });
  const classe = await prisma.classe.create({
    data: { codeClasse: uid('C'), libelle: 'L1 A', niveau: 'L1', filiereId: filiere.id },
  });
  const enseignant = await prisma.enseignant.create({
    data: { personnelId: ficheTitulaire.id, specialite: 'T', grade: 'A' },
  });
  const coursClasse = async (code: string) => {
    const cours = await prisma.coursScenarise.create({
      data: {
        enseignantId: enseignant.id,
        titre: `Cours ${code}`,
        codeCours: code,
        description: 'd',
        objectifsPedagogiques: 'o',
        statutValidation: StatutValidation.APPROUVE,
      },
    });
    return prisma.coursClasse.create({ data: { coursId: cours.id, classeId: classe.id } });
  };
  const c1 = await coursClasse(uid('A-C1'));
  const c2 = await coursClasse(uid('B-C2'));
  const epreuve = (coursClasseId: string, type: TypeEpreuve) =>
    prisma.epreuve.create({ data: { coursClasseId, type } });
  const c1cc = await epreuve(c1.id, TypeEpreuve.CC);
  const c1ex = await epreuve(c1.id, TypeEpreuve.EXAMEN);
  const c2ex = await epreuve(c2.id, TypeEpreuve.EXAMEN);

  const annee = await prisma.anneeUniversitaire.create({
    data: {
      libelle: uid('AU2026'),
      dateDebut: new Date(Date.UTC(2026, 8, 1)),
      dateFin: new Date(Date.UTC(2027, 5, 1)),
    },
  });

  const etudiant = async (nom: string) => {
    const c = await compte(['ETUDIANT'], nom);
    const e = await prisma.etudiant.create({
      data: {
        userId: c.id,
        matriculeUnique: options.matricule === false ? null : uid('MU'),
        dateNaissance: new Date(Date.UTC(2000, 0, 1)),
      },
    });
    const inscription = await prisma.inscription.create({
      data: { etudiantId: e.id, classeId: classe.id, anneeId: annee.id },
    });
    return { compte: c, etudiant: e, inscription };
  };
  const alpha = await etudiant('Alpha');
  const bah = await etudiant('Bah');

  // Régularité (S-01b) : preuve de paiement Parcoursup sur le dossier de l'année.
  if (options.regulier !== false) {
    await constaterPaiementTest(
      prisma,
      { etudiantId: alpha.etudiant.id, anneeId: annee.id, classeId: classe.id },
      scolarite.id,
    );
  }

  const noter = (epreuveId: string, inscriptionId: string, noteBrute: number) =>
    prisma.noteEtudiant.create({ data: { epreuveId, inscriptionId, noteBrute } });
  await noter(c1cc.id, alpha.inscription.id, 12);
  const alphaC1ex = await noter(c1ex.id, alpha.inscription.id, 15);
  await noter(c2ex.id, alpha.inscription.id, 13);

  const publieLe = new Date(Date.now() - 30 * JOUR_MS);
  const lotC1 = await prisma.lotNotes.create({
    data: { coursClasseId: c1.id, anneeId: annee.id, etapeCourante: EtapeCircuitNotes.PUBLIE, publieLe },
  });
  const lotC2 = await prisma.lotNotes.create({
    data: { coursClasseId: c2.id, anneeId: annee.id, etapeCourante: EtapeCircuitNotes.PUBLIE, publieLe },
  });

  await parametres.enregistrer(
    filiere.id,
    annee.id,
    {
      poidsCC: 1,
      poidsTP: 0,
      poidsExamen: 2,
      decimalesArrondi: 2,
      modeArrondi: ModeArrondi.DEMI_SUPERIEUR,
      seuilValidationCours: 10,
      regleRattrapage: RegleRattrapage.REMPLACE_MOYENNE_COURS,
      noteManquante: TraitementNoteManquante.COURS_INCOMPLET,
      mentions: [
        { libelle: 'Passable', seuil: 10 },
        { libelle: 'Bien', seuil: 14 },
      ],
    },
    dga,
  );
  await parametres.enregistrerMaquette(c1.id, { coefficient: 2, credits: 6 }, dga);
  await parametres.enregistrerMaquette(c2.id, { coefficient: 1, credits: 4 }, dga);

  await prisma.registreNumerotation.create({
    data: { code: 'RELEVE_NOTES', libelle: 'Relevés de notes', prefixe: 'RN' },
  });

  return { scolarite, titulaire, classe, c1, c2, annee, alpha, bah, alphaC1ex, lotC1, lotC2 };
}

type Scenario = Awaited<ReturnType<typeof scenario>>;

const demanderParScolarite = (s: Scenario) =>
  releves.demanderPourEtudiant(s.alpha.etudiant.id, s.annee.id, s.scolarite);

async function attendreRefus(promesse: Promise<unknown>, motif: RegExp) {
  await expect(promesse).rejects.toBeInstanceOf(ConflictException);
  await expect(promesse).rejects.toThrow(motif);
}

beforeAll(() => {
  prisma = createTestPrisma();
  repertoire = mkdtempSync(join(tmpdir(), 'isseg-n08-'));
  const config = lireConfigStockage({ STORAGE_DRIVER: 'local', STORAGE_LOCAL_DIR: repertoire });
  const audit = new AuditService();
  const storage = new StorageService(prisma as never, audit, creerPilotesDisponibles(config), config);
  documents = new DocumentsService(
    prisma as never,
    audit,
    new OutboxService(),
    new NumerotationService(),
    storage,
  );
  documents.onModuleInit();
  parametres = new ParametresCalculService(prisma as never, audit);
  const resultats = new ResultatsAnnuelsService(
    prisma as never,
    audit,
    new PerimetreService(prisma as never),
    parametres,
    { creditsObjectifDiplome: 129 },
  );
  releves = new RelevesNotesService(
    prisma as never,
    audit,
    resultats,
    parametres,
    new RegularityService(prisma as never, audit, CONFIG_REGULARITE_TEST),
    documents,
    { dureeJours: 15 },
  );
  releves.onModuleInit();
});

afterAll(async () => {
  await prisma.$disconnect();
  rmSync(repertoire, { recursive: true, force: true });
});

beforeEach(async () => {
  await truncateAll(prisma);
});

describe('Intégration — relevés de notes (N-08)', () => {
  it('délivrance : numéro, données figées, événement de génération, audit', async () => {
    const s = await scenario();

    const releve = await demanderParScolarite(s);

    expect(releve).toMatchObject({
      nouveau: true,
      remplace: null,
      statut: 'DEMANDE',
      anneeId: s.annee.id,
      classeLibelle: 'L1 A',
      fichierId: null,
    });
    expect(releve.numero).toMatch(/^RN-\d{4}-00001$/);

    const document = await prisma.documentGenere.findUniqueOrThrow({ where: { id: releve.documentId } });
    expect(document).toMatchObject({
      modele: MODELE_RELEVE_NOTES,
      entity: 'Inscription',
      entityId: s.alpha.inscription.id,
      demandeurId: s.scolarite.id,
    });
    // C1 : (12 + 2 × 15) / 3 = 14 ; C2 : 13 ; générale : (2 × 14 + 13) / 3 = 13,67.
    expect(document.donnees).toMatchObject({
      etudiant: {
        nom: 'Alpha',
        prenom: 'P',
        matricule: s.alpha.etudiant.matriculeUnique,
        dateNaissance: '2000-01-01',
      },
      filiere: { nom: 'Sciences de test' },
      classe: { libelle: 'L1 A', niveau: 'L1' },
      cours: [
        {
          code: expect.stringMatching(/^A-C1/),
          coefficient: '2.00',
          credits: 6,
          moyenne: '14.00',
          session: 'NORMALE',
          resultat: 'VALIDE',
          creditsAcquis: 6,
        },
        {
          code: expect.stringMatching(/^B-C2/),
          coefficient: '1.00',
          credits: 4,
          moyenne: '13.00',
          session: 'NORMALE',
          resultat: 'VALIDE',
          creditsAcquis: 4,
        },
      ],
      moyenneGenerale: '13.67',
      mention: 'Passable',
      creditsValides: 10,
      creditsInscrits: 10,
      remplace: null,
    });
    expect((document.donnees as { empreinteResultats: string }).empreinteResultats).toMatch(/^[0-9a-f]{64}$/);

    expect(
      await prisma.outboxEvent.count({
        where: { eventType: 'DocumentGenerationDemandee', aggregateId: releve.documentId },
      }),
    ).toBe(1);
    expect(
      await prisma.auditLog.count({
        where: {
          entity: 'DocumentGenere',
          entityId: releve.documentId,
          action: 'CREATE',
          utilisateurId: s.scolarite.id,
        },
      }),
    ).toBe(1);
  });

  it('résultats identiques : même relevé, sans nouveau numéro ; lecture tracée', async () => {
    const s = await scenario();
    const premier = await demanderParScolarite(s);

    const second = await releves.demanderMonReleve(s.annee.id, s.alpha.compte);

    expect(second).toMatchObject({ documentId: premier.documentId, numero: premier.numero, nouveau: false });
    expect(await prisma.documentGenere.count()).toBe(1);
    expect(
      await prisma.auditLog.count({
        where: {
          entity: 'Etudiant',
          entityId: s.alpha.etudiant.id,
          action: 'READ',
          utilisateurId: s.alpha.compte.id,
        },
      }),
    ).toBe(1);
  });

  it('résultats rectifiés (correction N-06) : nouveau relevé qui remplace le précédent', async () => {
    const s = await scenario();
    const premier = await demanderParScolarite(s);

    await prisma.noteEtudiant.update({ where: { id: s.alphaC1ex.id }, data: { noteBrute: 18 } });
    const rectifie = await demanderParScolarite(s);

    expect(rectifie).toMatchObject({ nouveau: true, remplace: premier.numero });
    expect(rectifie.numero).toMatch(/-00002$/);
    const document = await prisma.documentGenere.findUniqueOrThrow({ where: { id: rectifie.documentId } });
    expect(document.donnees).toMatchObject({ remplace: premier.numero, cours: [{ moyenne: '16.00' }, {}] });
    expect(document.revoqueLe).toBeNull();

    // Le relevé remplacé ne fait plus foi ; l'étudiant le voit dans sa liste.
    const remplace = await prisma.documentGenere.findUniqueOrThrow({ where: { id: premier.documentId } });
    expect(remplace).toMatchObject({
      revoqueLe: expect.any(Date),
      revoqueParId: s.scolarite.id,
      motifRevocation: `Remplacé par le relevé n° ${rectifie.numero}`,
    });
    await expect(documents.verifier(remplace.jetonVerification)).resolves.toMatchObject({ valide: false });
    const { data } = await releves.mesReleves(PAGE, s.alpha.compte);
    expect(data.map((r) => [r.numero, r.revoqueLe !== null])).toEqual([
      [rectifie.numero, false],
      [premier.numero, true],
    ]);

    // Retour aux résultats d'origine : jamais le relevé révoqué, un nouveau numéro.
    await prisma.noteEtudiant.update({
      where: { id: s.alphaC1ex.id },
      data: { noteBrute: s.alphaC1ex.noteBrute },
    });
    const retabli = await demanderParScolarite(s);
    expect(retabli).toMatchObject({ nouveau: true, remplace: rectifie.numero, revoqueLe: null });
    expect(retabli.numero).toMatch(/-00003$/);
    expect(await prisma.documentGenere.count({ where: { revoqueLe: null } })).toBe(1);
  });

  it('relevé révoqué par ADMIN : une nouvelle demande donne un nouveau relevé', async () => {
    const s = await scenario();
    const premier = await demanderParScolarite(s);
    await documents.revoquerParAdmin(premier.documentId, 'Identité erronée', s.scolarite.id);

    const second = await demanderParScolarite(s);
    expect(second).toMatchObject({ nouveau: true, remplace: premier.numero });
    expect(
      await prisma.documentGenere.findUniqueOrThrow({ where: { id: premier.documentId } }),
    ).toMatchObject({
      motifRevocation: 'Identité erronée',
    });
  });

  it('lecture : l’étudiant titulaire et la Scolarité ; pas un autre étudiant', async () => {
    const s = await scenario();
    const releve = await demanderParScolarite(s);
    const autreScolarite = await compte(['SCOLARITE']);

    await expect(documents.findOne(releve.documentId, s.alpha.compte as never)).resolves.toMatchObject({
      numero: releve.numero,
    });
    await expect(documents.findOne(releve.documentId, autreScolarite as never)).resolves.toMatchObject({
      numero: releve.numero,
    });
    await expect(documents.findOne(releve.documentId, s.bah.compte as never)).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('listes paginées : mes relevés et ceux d’un étudiant, consultations journalisées', async () => {
    const s = await scenario();
    const releve = await demanderParScolarite(s);

    const miens = await releves.mesReleves(PAGE, s.alpha.compte);
    expect(miens.data).toEqual([
      expect.objectContaining({ documentId: releve.documentId, numero: releve.numero, anneeId: s.annee.id }),
    ]);
    expect(miens.meta).toMatchObject({ total: 1, page: 1 });
    expect((await releves.mesReleves(PAGE, s.bah.compte)).data).toEqual([]);

    const siens = await releves.relevesEtudiant({ ...PAGE, etudiantId: s.alpha.etudiant.id }, s.scolarite);
    expect(siens.data.map((r) => r.documentId)).toEqual([releve.documentId]);
    expect(
      await prisma.auditLog.count({
        where: { entity: 'Etudiant', entityId: s.alpha.etudiant.id, action: 'READ' },
      }),
    ).toBe(2);

    await expect(
      releves.relevesEtudiant({ ...PAGE, etudiantId: '00000000-0000-4000-8000-000000000000' }, s.scolarite),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  describe('refus (409) sans aucun document créé', () => {
    afterEach(async () => {
      expect(await prisma.documentGenere.count()).toBe(0);
    });

    it('registre RELEVE_NOTES absent ou inactif', async () => {
      const s = await scenario();
      await prisma.registreNumerotation.update({ where: { code: 'RELEVE_NOTES' }, data: { actif: false } });
      await attendreRefus(demanderParScolarite(s), /registre de numérotation RELEVE_NOTES/);
    });

    it('étudiant non régulier', async () => {
      const s = await scenario({ regulier: false });
      await attendreRefus(demanderParScolarite(s), /pas régulier/);
    });

    it('étudiant sans matricule', async () => {
      const s = await scenario({ matricule: false });
      await attendreRefus(demanderParScolarite(s), /matricule/);
    });

    it('résultats incomplets : lot d’un cours non publié', async () => {
      const s = await scenario();
      await prisma.lotNotes.update({
        where: { id: s.lotC2.id },
        data: { etapeCourante: EtapeCircuitNotes.GRAND_CONSEIL, publieLe: null },
      });
      await attendreRefus(demanderParScolarite(s), /incomplets/);
    });

    it('période de réclamation en cours', async () => {
      const s = await scenario();
      await prisma.lotNotes.update({ where: { id: s.lotC1.id }, data: { publieLe: new Date() } });
      await attendreRefus(demanderParScolarite(s), /période de réclamation/);
    });

    it('réclamation de l’étudiant à instruire', async () => {
      const s = await scenario();
      await prisma.reclamationNotes.create({
        data: { lotId: s.lotC1.id, etudiantId: s.alpha.etudiant.id, motif: 'Erreur' },
      });
      await attendreRefus(demanderParScolarite(s), /réclamation/);
    });

    it('correction en attente sur ses notes', async () => {
      const s = await scenario();
      await prisma.correctionNotes.create({
        data: {
          lotId: s.lotC1.id,
          demandeurId: s.titulaire.id,
          motif: 'Report',
          lignes: { create: [{ noteEtudiantId: s.alphaC1ex.id, ancienneValeur: 15, nouvelleValeur: 16 }] },
        },
      });
      await attendreRefus(demanderParScolarite(s), /correction/);
    });

    it('rattrapage en cours sur une matière à rattraper', async () => {
      const s = await scenario();
      await prisma.noteEtudiant.update({ where: { id: s.alphaC1ex.id }, data: { noteBrute: 5 } });
      await prisma.lotNotes.create({
        data: { coursClasseId: s.c1.id, anneeId: s.annee.id, session: SessionNotes.RATTRAPAGE },
      });
      await attendreRefus(demanderParScolarite(s), /rattrapage/);
    });
  });

  it('aucune inscription pour l’année : 404', async () => {
    const s = await scenario();
    await expect(
      releves.demanderPourEtudiant(s.alpha.etudiant.id, s.c1.id, s.scolarite),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
