import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import {
  EtapeCircuitNotes,
  PrismaClient,
  SessionNotes,
  StatutValidation,
  TypeEpreuve,
} from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../../test/prisma-test-client';
import { AuditService } from '../../common/audit/audit.service';
import { NoteEtudiantService } from './note-etudiant.service';
import { PerimetreService } from '../../academic/perimetre/perimetre.service';

// ── Utilitaires ──────────────────────────────────────────────────────────────
let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;

let prisma: PrismaClient;
/**
 * Acteur des mutations, présent RÉELLEMENT en base : `AuditLog.utilisateurId`
 * porte une clé étrangère vers `Utilisateur`.
 */
let acteurId: string;
let service: NoteEtudiantService;
/** Classe des cours et des inscriptions du test : une note exige la même. */
let classeId: string;

async function makeClasse() {
  const filiere = await prisma.filiere.create({ data: { code: uid('F'), nom: 'Filiere test' } });
  const classe = await prisma.classe.create({
    data: { codeClasse: uid('C'), libelle: 'Classe test', niveau: 'L1', filiereId: filiere.id },
  });
  return classe.id;
}

/** Cours + classe + affectation + épreuve, avec l'enseignant réellement titulaire. */
async function makeScenario(statutValidation: StatutValidation = StatutValidation.APPROUVE) {
  const teacherUser = await prisma.utilisateur.create({
    data: { nom: 'Ens', prenom: 'Seignant', email: uid('ens') + '@t.local', motDePasseHash: 'x' },
  });
  const personnel = await prisma.personnel.create({
    data: {
      userId: teacherUser.id,
      matricule: uid('MAT'),
      poste: 'Enseignant',
      dateEmbauche: new Date(Date.UTC(2020, 0, 1)),
      salaire: 0,
    },
  });
  const enseignant = await prisma.enseignant.create({
    data: { personnelId: personnel.id, specialite: 'Test', grade: 'A' },
  });
  const cours = await prisma.coursScenarise.create({
    data: {
      enseignantId: enseignant.id,
      titre: 'Cours test',
      codeCours: uid('CRS'),
      description: 'desc',
      objectifsPedagogiques: 'obj',
      statutValidation,
    },
  });
  const coursClasse = await prisma.coursClasse.create({
    data: { coursId: cours.id, classeId },
  });
  const epreuve = await prisma.epreuve.create({
    data: { coursClasseId: coursClasse.id, type: TypeEpreuve.CC },
  });
  return { teacherUserId: teacherUser.id, cours, coursClasse, epreuve };
}

/** Etudiant + Inscription dans la classe du test (ou une autre), pour rattacher une NoteEtudiant. */
async function makeInscription(classe = classeId) {
  const studentUser = await prisma.utilisateur.create({
    data: { nom: 'Etu', prenom: 'Diant', email: uid('etu') + '@t.local', motDePasseHash: 'x' },
  });
  const etudiant = await prisma.etudiant.create({
    data: { userId: studentUser.id, dateNaissance: new Date(Date.UTC(2000, 0, 1)) },
  });
  const annee = await prisma.anneeUniversitaire.create({
    data: {
      libelle: uid('AU'),
      dateDebut: new Date(Date.UTC(2026, 8, 1)),
      dateFin: new Date(Date.UTC(2027, 5, 1)),
    },
  });
  return prisma.inscription.create({
    data: { etudiantId: etudiant.id, classeId: classe, anneeId: annee.id },
  });
}

/**
 * Acteur ADMIN des tests. Son identifiant doit correspondre à un utilisateur
 * RÉEL depuis BACK-01 : l'audit métier écrit `AuditLog.utilisateurId`, qui
 * porte une clé étrangère vers `Utilisateur`. Un identifiant fictif ferait
 * échouer l'audit, et avec lui la transaction métier.
 */
let ADMIN: { id: string; roles: string[] };

/** Pagination par défaut (cf. PaginationDto) — page 1, 20 éléments. */
const PAGE_DEFAUT = { page: 1, limit: 20 };

/**
 * ADMIN réel (ligne Utilisateur existante), requis pour les appels update()
 * car NoteEtudiantHistory.modifieParId porte une FK vers Utilisateur, et pour
 * create/findAll/findOne, qui écrivent un AuditLog (mutation ou consultation).
 */
async function makeAdminUtilisateur() {
  const user = await prisma.utilisateur.create({
    data: { nom: 'Admin', prenom: 'Test', email: uid('admin') + '@t.local', motDePasseHash: 'x' },
  });
  return { id: user.id, roles: ['ADMIN'] };
}

// ── Setup ────────────────────────────────────────────────────────────────────
beforeAll(() => {
  prisma = createTestPrisma(); // garde-fou : refuse si != isseg_test
  service = new NoteEtudiantService(prisma as never, new AuditService(), new PerimetreService(prisma as never));
});

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await truncateAll(prisma);
  classeId = await makeClasse();
  ADMIN = await makeAdminUtilisateur();

  const acteur = await prisma.utilisateur.create({
    data: {
      nom: 'Admin',
      prenom: 'Acteur',
      email: `acteur-audit-${Date.now()}-${Math.random()}@isseg-test.local`,
      motDePasseHash: 'hash-non-significatif',
      estActif: true,
    },
  });
  acteurId = acteur.id;
});

// ════════════════════════════════════════════════════════════════════════════
describe('Intégration — NoteEtudiantService (isseg_test)', () => {
  // ── create ────────────────────────────────────────────────────────────────
  describe('create', () => {
    it('création nominale : persistée en base avec les bons champs', async () => {
      const { teacherUserId, epreuve } = await makeScenario();
      const inscription = await makeInscription();

      const result = await service.create(
        { epreuveId: epreuve.id, inscriptionId: inscription.id, noteBrute: 14.5 },
        { id: teacherUserId, roles: ['ENSEIGNANT'] },);

      expect(result.noteBrute).toBe(14.5);
      const persisted = await prisma.noteEtudiant.findUnique({ where: { id: result.id } });
      expect(persisted).not.toBeNull();
      expect(Number(persisted!.noteBrute)).toBe(14.5);
    });

    it('Epreuve inexistante : 404, aucune écriture', async () => {
      const inscription = await makeInscription();

      await expect(
        service.create(
          { epreuveId: '00000000-0000-4000-8000-000000000000', inscriptionId: inscription.id, noteBrute: 10 },
          ADMIN,),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(await prisma.noteEtudiant.count()).toBe(0);
    });

    it('Inscription inexistante : 404, aucune écriture', async () => {
      const { epreuve } = await makeScenario();

      await expect(
        service.create(
          { epreuveId: epreuve.id, inscriptionId: '00000000-0000-4000-8000-000000000000', noteBrute: 10 },
          ADMIN,),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(await prisma.noteEtudiant.count()).toBe(0);
    });

    it('étudiant d’une autre classe : 409 pour tous, aucune écriture', async () => {
      const { teacherUserId, epreuve } = await makeScenario();
      const inscription = await makeInscription(await makeClasse());
      const dto = { epreuveId: epreuve.id, inscriptionId: inscription.id, noteBrute: 10 };

      for (const user of [ADMIN, { id: teacherUserId, roles: ['ENSEIGNANT'] }]) {
        await expect(service.create(dto, user)).rejects.toBeInstanceOf(ConflictException);
      }
      expect(await prisma.noteEtudiant.count()).toBe(0);
    });

    it('cours non APPROUVE : 409, aucune écriture', async () => {
      const { epreuve } = await makeScenario(StatutValidation.EN_ATTENTE);
      const inscription = await makeInscription();

      await expect(
        service.create({ epreuveId: epreuve.id, inscriptionId: inscription.id, noteBrute: 10 }, ADMIN),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(await prisma.noteEtudiant.count()).toBe(0);
    });

    it('doublon (epreuveId + inscriptionId) : 409', async () => {
      const { epreuve } = await makeScenario();
      const inscription = await makeInscription();
      await service.create({ epreuveId: epreuve.id, inscriptionId: inscription.id, noteBrute: 10 }, ADMIN);

      await expect(
        service.create({ epreuveId: epreuve.id, inscriptionId: inscription.id, noteBrute: 11 }, ADMIN),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('enseignant non titulaire : 403, aucune écriture', async () => {
      const { epreuve } = await makeScenario();
      const inscription = await makeInscription();

      await expect(
        service.create(
          { epreuveId: epreuve.id, inscriptionId: inscription.id, noteBrute: 10 },
          { id: 'un-autre-enseignant', roles: ['ENSEIGNANT'] },),
      ).rejects.toBeInstanceOf(ForbiddenException);
      expect(await prisma.noteEtudiant.count()).toBe(0);
    });

    it('enseignant titulaire : autorisé', async () => {
      const { teacherUserId, epreuve } = await makeScenario();
      const inscription = await makeInscription();

      const result = await service.create(
        { epreuveId: epreuve.id, inscriptionId: inscription.id, noteBrute: 12 },
        { id: teacherUserId, roles: ['ENSEIGNANT'] },);

      expect(result.noteBrute).toBe(12);
    });
  });

  // ── findAll ───────────────────────────────────────────────────────────────
  describe('findAll', () => {
    it('sans filtre, avec filtre epreuveId, avec filtre inscriptionId, combinaison', async () => {
      const s1 = await makeScenario();
      const s2 = await makeScenario();
      const insc1 = await makeInscription();
      const insc2 = await makeInscription();

      const n1 = await service.create({ epreuveId: s1.epreuve.id, inscriptionId: insc1.id, noteBrute: 10 }, ADMIN);
      await service.create({ epreuveId: s1.epreuve.id, inscriptionId: insc2.id, noteBrute: 11 }, ADMIN);
      await service.create({ epreuveId: s2.epreuve.id, inscriptionId: insc1.id, noteBrute: 12 }, ADMIN);

      expect((await service.findAll({ ...PAGE_DEFAUT }, ADMIN)).data).toHaveLength(3);
      expect(
        (await service.findAll({ ...PAGE_DEFAUT, epreuveId: s1.epreuve.id }, ADMIN)).data,
      ).toHaveLength(2);
      expect(
        (await service.findAll({ ...PAGE_DEFAUT, inscriptionId: insc1.id }, ADMIN)).data,
      ).toHaveLength(2);
      const combined = await service.findAll(
        { ...PAGE_DEFAUT, epreuveId: s1.epreuve.id, inscriptionId: insc1.id },
        ADMIN,
      );
      expect(combined.data).toHaveLength(1);
      expect(combined.data[0].id).toBe(n1.id);
      expect(combined.meta).toEqual({ total: 1, page: 1, limit: 20, totalPages: 1 });
    });

    // ── Pagination (BACK-02-B1) ─────────────────────────────────────────────

    it('page par défaut : meta cohérent avec le nombre réel d’enregistrements', async () => {
      const s1 = await makeScenario();
      for (let i = 0; i < 3; i++) {
        const insc = await makeInscription();
        await service.create({ epreuveId: s1.epreuve.id, inscriptionId: insc.id, noteBrute: 10 }, ADMIN);
      }

      const result = await service.findAll({ ...PAGE_DEFAUT }, ADMIN);

      expect(result.data).toHaveLength(3);
      expect(result.meta).toEqual({ total: 3, page: 1, limit: 20, totalPages: 1 });
    });

    it('dernière page partielle : totalPages arrondi au supérieur, data tronquée', async () => {
      const s1 = await makeScenario();
      for (let i = 0; i < 5; i++) {
        const insc = await makeInscription();
        await service.create({ epreuveId: s1.epreuve.id, inscriptionId: insc.id, noteBrute: 10 }, ADMIN);
      }

      const page3 = await service.findAll({ page: 3, limit: 2 }, ADMIN);

      expect(page3.data).toHaveLength(1);
      expect(page3.meta).toEqual({ total: 5, page: 3, limit: 2, totalPages: 3 });
    });

    it('collection vide : data vide et totalPages plancher à 1', async () => {
      const result = await service.findAll({ ...PAGE_DEFAUT }, ADMIN);

      expect(result.data).toEqual([]);
      expect(result.meta).toEqual({ total: 0, page: 1, limit: 20, totalPages: 1 });
    });

    it('pagination + filtre : meta.total ne compte que les lignes filtrées', async () => {
      const s1 = await makeScenario();
      const s2 = await makeScenario();
      const insc1 = await makeInscription();
      const insc2 = await makeInscription();
      await service.create({ epreuveId: s1.epreuve.id, inscriptionId: insc1.id, noteBrute: 10 }, ADMIN);
      await service.create({ epreuveId: s1.epreuve.id, inscriptionId: insc2.id, noteBrute: 11 }, ADMIN);
      await service.create({ epreuveId: s2.epreuve.id, inscriptionId: insc1.id, noteBrute: 12 }, ADMIN);

      const result = await service.findAll({ page: 1, limit: 1, epreuveId: s1.epreuve.id }, ADMIN);

      expect(result.data).toHaveLength(1);
      expect(result.meta).toEqual({ total: 2, page: 1, limit: 1, totalPages: 2 });
    });

    it('ENSEIGNANT : meta.total est borné par le scoping RBAC, pas par la table entière', async () => {
      const mien = await makeScenario();
      const autre = await makeScenario();
      const insc1 = await makeInscription();
      const insc2 = await makeInscription();
      await service.create({ epreuveId: mien.epreuve.id, inscriptionId: insc1.id, noteBrute: 10 }, ADMIN);
      await service.create({ epreuveId: mien.epreuve.id, inscriptionId: insc2.id, noteBrute: 11 }, ADMIN);
      await service.create({ epreuveId: autre.epreuve.id, inscriptionId: insc1.id, noteBrute: 12 }, ADMIN);

      const result = await service.findAll(
        { page: 1, limit: 1 },
        { id: mien.teacherUserId, roles: ['ENSEIGNANT'] },
      );

      expect(result.data).toHaveLength(1);
      expect(result.meta).toEqual({ total: 2, page: 1, limit: 1, totalPages: 2 });
    });
  });

  // ── findOne ───────────────────────────────────────────────────────────────
  describe('findAll — filtre lotId', () => {
    /** Un lot NORMALE de deux étudiants, et des notes voisines qui n'en font pas partie. */
    async function makeLot() {
      const scenario = await makeScenario();
      const { coursClasse, epreuve } = scenario;
      const insA = await makeInscription();
      const { anneeId } = insA;
      const autreAnnee = await makeInscription();
      const etuB = await makeInscription();
      const insB = await prisma.inscription.create({
        data: { etudiantId: etuB.etudiantId, classeId: etuB.classeId, anneeId },
      });
      const nommer = async (etudiantId: string, nom: string) => {
        const { userId } = await prisma.etudiant.findUniqueOrThrow({ where: { id: etudiantId } });
        await prisma.utilisateur.update({ where: { id: userId }, data: { nom } });
      };
      await nommer(insA.etudiantId, 'Zoumanigui');
      await nommer(insB.etudiantId, 'Bah');

      const examen = await prisma.epreuve.create({
        data: { coursClasseId: coursClasse.id, type: TypeEpreuve.EXAMEN },
      });
      const rattrapage = await prisma.epreuve.create({
        data: { coursClasseId: coursClasse.id, type: TypeEpreuve.RATTRAPAGE },
      });
      const { epreuve: autreCours } = await makeScenario();
      const noter = (epreuveId: string, inscriptionId: string, noteBrute: number) =>
        prisma.noteEtudiant.create({ data: { epreuveId, inscriptionId, noteBrute } });
      await noter(examen.id, insA.id, 11);
      await noter(epreuve.id, insB.id, 12);
      await noter(epreuve.id, insA.id, 13);
      await noter(examen.id, insB.id, 14);
      await noter(rattrapage.id, insA.id, 1);
      await noter(epreuve.id, autreAnnee.id, 2);
      await noter(autreCours.id, insA.id, 3);

      const lot = await prisma.lotNotes.create({
        data: { coursClasseId: coursClasse.id, anneeId, session: SessionNotes.NORMALE },
      });
      return { ...scenario, lot };
    }

    it('seules les notes du cours-classe, de l’année et de la session, groupées par étudiant', async () => {
      const { lot } = await makeLot();

      const { data, meta } = await service.findAll({ ...PAGE_DEFAUT, lotId: lot.id }, ADMIN);

      expect(meta.total).toBe(4);
      expect(data.map((n) => [n.etudiantNom, n.epreuveType, n.noteBrute])).toEqual([
        ['Bah', 'CC', 12],
        ['Bah', 'EXAMEN', 14],
        ['Zoumanigui', 'CC', 13],
        ['Zoumanigui', 'EXAMEN', 11],
      ]);
      const journal = await prisma.auditLog.findFirstOrThrow({ where: { action: 'READ' } });
      expect(journal.entityId).toBe(lot.id);
    });

    it('n’élargit pas la portée : enseignant titulaire oui, autre enseignant et chef hors périmètre non', async () => {
      const { lot, teacherUserId, coursClasse } = await makeLot();
      const autre = await makeScenario();
      const query = { ...PAGE_DEFAUT, lotId: lot.id };

      const total = async (id: string, role: string) =>
        (await service.findAll(query, { id, roles: [role] })).meta.total;
      expect(await total(teacherUserId, 'ENSEIGNANT')).toBe(4);
      expect(await total(autre.teacherUserId, 'ENSEIGNANT')).toBe(0);
      expect(await total(autre.teacherUserId, 'CHEF_DEPARTEMENT')).toBe(0);

      // Le même compte, une fois directeur du département de la filière du lot.
      const directeur = await prisma.personnel.findUniqueOrThrow({
        where: { userId: autre.teacherUserId },
      });
      const { classe } = await prisma.coursClasse.findUniqueOrThrow({
        where: { id: coursClasse.id },
        select: { classe: { select: { filiereId: true } } },
      });
      const departement = await prisma.departement.create({
        data: { code: uid('D'), nom: 'Dép', description: 'd', directeurId: directeur.id },
      });
      await prisma.filiere.update({
        where: { id: classe.filiereId },
        data: { departementId: departement.id },
      });
      expect(await total(autre.teacherUserId, 'CHEF_DEPARTEMENT')).toBe(4);
    });

    it('lot inconnu : liste vide, jamais toutes les notes', async () => {
      await makeLot();

      const { data, meta } = await service.findAll(
        { ...PAGE_DEFAUT, lotId: '00000000-0000-4000-8000-000000000000' },
        ADMIN,
      );

      expect(data).toEqual([]);
      expect(meta.total).toBe(0);
    });
  });

  describe('findOne', () => {
    it('note existante : données conformes', async () => {
      const { epreuve } = await makeScenario();
      const inscription = await makeInscription();
      const created = await service.create(
        { epreuveId: epreuve.id, inscriptionId: inscription.id, noteBrute: 13 },
        ADMIN,);

      const result = await service.findOne(created.id, ADMIN);

      expect(result).toMatchObject({ id: created.id, epreuveId: epreuve.id, inscriptionId: inscription.id });
    });

    it('note inexistante : 404', async () => {
      await expect(service.findOne('00000000-0000-4000-8000-000000000000', ADMIN)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  // ── update ────────────────────────────────────────────────────────────────
  describe('update', () => {
    it('modification réussie par l’enseignant propriétaire : note + historique réellement persistés', async () => {
      const { teacherUserId, epreuve } = await makeScenario();
      const inscription = await makeInscription();
      const created = await service.create(
        { epreuveId: epreuve.id, inscriptionId: inscription.id, noteBrute: 10 },
        { id: teacherUserId, roles: ['ENSEIGNANT'] },);

      const result = await service.update(
        created.id,
        { noteBrute: 16, motif: 'Correction erreur de saisie' },
        { id: teacherUserId, roles: ['ENSEIGNANT'] },
      );

      expect(result.noteBrute).toBe(16);
      const persisted = await prisma.noteEtudiant.findUnique({ where: { id: created.id } });
      expect(Number(persisted!.noteBrute)).toBe(16);

      const history = await prisma.noteEtudiantHistory.findMany({ where: { noteEtudiantId: created.id } });
      expect(history).toHaveLength(1);
      expect(Number(history[0].ancienneValeur)).toBe(10);
      expect(Number(history[0].nouvelleValeur)).toBe(16);
      expect(history[0].modifieParId).toBe(teacherUserId);
      expect(history[0].motif).toBe('Correction erreur de saisie');
    });

    it('note inexistante : 404', async () => {
      await expect(
        service.update('00000000-0000-4000-8000-000000000000', { noteBrute: 10 }, ADMIN),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('enseignant non propriétaire : 403, aucune modification ni historique', async () => {
      const { epreuve } = await makeScenario();
      const inscription = await makeInscription();
      const created = await service.create({ epreuveId: epreuve.id, inscriptionId: inscription.id, noteBrute: 10 }, ADMIN);

      await expect(
        service.update(created.id, { noteBrute: 18 }, { id: 'un-autre', roles: ['ENSEIGNANT'] }),
      ).rejects.toBeInstanceOf(ForbiddenException);

      const persisted = await prisma.noteEtudiant.findUnique({ where: { id: created.id } });
      expect(Number(persisted!.noteBrute)).toBe(10);
      expect(await prisma.noteEtudiantHistory.count({ where: { noteEtudiantId: created.id } })).toBe(0);
    });

    it('note inchangée : aucun historique créé', async () => {
      const { epreuve } = await makeScenario();
      const inscription = await makeInscription();
      const created = await service.create({ epreuveId: epreuve.id, inscriptionId: inscription.id, noteBrute: 10 }, ADMIN);

      const result = await service.update(created.id, { noteBrute: 10 }, ADMIN);

      expect(result.noteBrute).toBe(10);
      expect(await prisma.noteEtudiantHistory.count({ where: { noteEtudiantId: created.id } })).toBe(0);
    });

    it('motif absent : historique persisté avec motif null', async () => {
      const { epreuve } = await makeScenario();
      const inscription = await makeInscription();
      const created = await service.create({ epreuveId: epreuve.id, inscriptionId: inscription.id, noteBrute: 10 }, ADMIN);
      const admin = await makeAdminUtilisateur();

      await service.update(created.id, { noteBrute: 12 }, admin);

      const history = await prisma.noteEtudiantHistory.findMany({ where: { noteEtudiantId: created.id } });
      expect(history[0].motif).toBeNull();
    });
  });

  // ── Verrouillage (N-02) ───────────────────────────────────────────────────
  describe('verrouillage (N-02)', () => {
    /** Note saisie, puis lot de la note constitué et placé à `etape`. */
    async function noteDansLot(etape: EtapeCircuitNotes) {
      const { coursClasse, epreuve } = await makeScenario();
      const inscription = await makeInscription();
      const note = await service.create(
        { epreuveId: epreuve.id, inscriptionId: inscription.id, noteBrute: 10 },
        ADMIN,
      );
      await prisma.lotNotes.create({
        data: {
          coursClasseId: coursClasse.id,
          anneeId: inscription.anneeId,
          session: SessionNotes.NORMALE,
          etapeCourante: etape,
          // Un lot publié porte sa date de publication (contrainte CHECK, N-04).
          publieLe: etape === EtapeCircuitNotes.PUBLIE ? new Date() : null,
        },
      });
      return { note, epreuve, inscription };
    }

    it('lot à SAISIE_ENSEIGNANT : modification autorisée', async () => {
      const { note } = await noteDansLot(EtapeCircuitNotes.SAISIE_ENSEIGNANT);

      await expect(service.update(note.id, { noteBrute: 12 }, ADMIN)).resolves.toMatchObject({
        noteBrute: 12,
      });
    });

    it('lot soumis : modification et suppression refusées (409), même pour ADMIN, note intacte', async () => {
      const { note } = await noteDansLot(EtapeCircuitNotes.SECTION);

      await expect(service.update(note.id, { noteBrute: 12 }, ADMIN)).rejects.toBeInstanceOf(
        ConflictException,
      );
      await expect(service.remove(note.id, acteurId)).rejects.toBeInstanceOf(ConflictException);

      const persisted = await prisma.noteEtudiant.findUnique({ where: { id: note.id } });
      expect(Number(persisted!.noteBrute)).toBe(10);
      expect(await prisma.noteEtudiantHistory.count({ where: { noteEtudiantId: note.id } })).toBe(0);
    });

    it('lot soumis : aucune nouvelle note sur une autre épreuve du même cours-classe', async () => {
      const { epreuve, inscription } = await noteDansLot(EtapeCircuitNotes.GRAND_CONSEIL);
      const examen = await prisma.epreuve.create({
        data: { coursClasseId: epreuve.coursClasseId, type: TypeEpreuve.EXAMEN },
      });

      await expect(
        service.create({ epreuveId: examen.id, inscriptionId: inscription.id, noteBrute: 9 }, ADMIN),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(await prisma.noteEtudiant.count({ where: { epreuveId: examen.id } })).toBe(0);
    });

    it('lot de la session NORMALE soumis : la session RATTRAPAGE reste ouverte', async () => {
      const { epreuve, inscription } = await noteDansLot(EtapeCircuitNotes.PUBLIE);
      const rattrapage = await prisma.epreuve.create({
        data: { coursClasseId: epreuve.coursClasseId, type: TypeEpreuve.RATTRAPAGE },
      });

      await expect(
        service.create(
          { epreuveId: rattrapage.id, inscriptionId: inscription.id, noteBrute: 11 },
          ADMIN,
        ),
      ).resolves.toMatchObject({ noteBrute: 11 });
    });
  });

  // ── remove ────────────────────────────────────────────────────────────────
  describe('remove', () => {
    it('note inexistante : 404', async () => {
      await expect(service.remove('00000000-0000-4000-8000-000000000000', acteurId)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('note avec historique : 409, note et historique conservés', async () => {
      const { epreuve } = await makeScenario();
      const inscription = await makeInscription();
      const created = await service.create({ epreuveId: epreuve.id, inscriptionId: inscription.id, noteBrute: 10 }, ADMIN);
      const admin = await makeAdminUtilisateur();
      await service.update(created.id, { noteBrute: 15 }, admin);

      await expect(service.remove(created.id, acteurId)).rejects.toBeInstanceOf(ConflictException);

      expect(await prisma.noteEtudiant.findUnique({ where: { id: created.id } })).not.toBeNull();
      expect(await prisma.noteEtudiantHistory.count({ where: { noteEtudiantId: created.id } })).toBe(1);
    });

    it('suppression nominale : note absente en base ensuite', async () => {
      const { epreuve } = await makeScenario();
      const inscription = await makeInscription();
      const created = await service.create({ epreuveId: epreuve.id, inscriptionId: inscription.id, noteBrute: 10 }, ADMIN);

      await service.remove(created.id, acteurId);

      expect(await prisma.noteEtudiant.findUnique({ where: { id: created.id } })).toBeNull();
    });
  });

  // ── Audit métier (BACK-01, lot 4) — vérifié en base ───────────────────────

  describe('audit métier', () => {
    async function auditsDe(entityId: string) {
      return prisma.auditLog.findMany({
        where: { entity: 'NoteEtudiant', entityId },
        orderBy: { createdAt: 'asc' },
      });
    }

    it('create : CREATE attribué à l\'acteur, SANS la valeur de la note', async () => {
      const { epreuve } = await makeScenario();
      const inscription = await makeInscription();

      const note = await service.create(
        { epreuveId: epreuve.id, inscriptionId: inscription.id, noteBrute: 17.25 },
        ADMIN,
      );

      const audits = await auditsDe(note.id);
      expect(audits).toHaveLength(1);
      expect(audits[0].action).toBe('CREATE');
      expect(audits[0].utilisateurId).toBe(ADMIN.id);
      // Frontière avec la traçabilité spécialisée : la VALEUR n'appartient pas
      // à l'audit générique, elle relève de NoteEtudiantHistory.
      expect(JSON.stringify(audits[0].details)).not.toContain('17.25');
      expect(audits[0].details).toMatchObject({ epreuveId: epreuve.id });
    });

    it('update : aucun audit générique, NoteEtudiantHistory reste la seule trace', async () => {
      const { epreuve } = await makeScenario();
      const inscription = await makeInscription();
      const note = await service.create(
        { epreuveId: epreuve.id, inscriptionId: inscription.id, noteBrute: 10 },
        ADMIN,
      );

      await service.update(note.id, { noteBrute: 12, motif: 'correction' }, ADMIN);

      // Une seule entrée générique : celle de la création. La modification est
      // volontairement absente, conformément à DEC-03.
      expect((await auditsDe(note.id)).map((a) => a.action)).toEqual(['CREATE']);
      expect(
        await prisma.noteEtudiantHistory.count({ where: { noteEtudiantId: note.id } }),
      ).toBeGreaterThan(0);
    });

    it('ATOMICITÉ : un audit impossible annule la création de la note', async () => {
      const { epreuve } = await makeScenario();
      const inscription = await makeInscription();

      await expect(
        service.create(
          { epreuveId: epreuve.id, inscriptionId: inscription.id, noteBrute: 10 },
          { id: '00000000-0000-0000-0000-000000000000', roles: ['ADMIN'] },
        ),
      ).rejects.toBeDefined();

      expect(await prisma.noteEtudiant.count({ where: { epreuveId: epreuve.id } })).toBe(0);
    });
  });
});
