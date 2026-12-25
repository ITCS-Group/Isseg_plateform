import { ConflictException, ForbiddenException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaClient, StatutEmprunt, StatutOuvrage, TypeAbonne } from '@prisma/client';
import { makeLoanRulesService } from '../../../test/loan-rules-test';
import { createTestPrisma, truncateAll } from '../../../test/prisma-test-client';
import { CONFIG_REGULARITE_TEST, constaterPaiementTest } from '../../../test/regularite-test';
import { RegularityService } from '../../scolarite/regularity/regularity.service';
import { AuditService } from '../../common/audit/audit.service';
import { OuvrageService } from '../ouvrages/ouvrage.service';
import { ReservationService } from '../reservations/reservation.service';
import { EmpruntService } from './emprunt.service';

let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;

let prisma: PrismaClient;

/**
 * Acteur des mutations, présent RÉELLEMENT en base : `AuditLog.utilisateurId`
 * porte une clé étrangère vers `Utilisateur`.
 */
let acteurId: string;

/** Service avec la config par défaut : seul ENSEIGNANT emprunte à domicile. */
function makeService(typesAutorises: string[] = ['ENSEIGNANT']) {
  const config = new ConfigService({ bibliotheque: { empruntDomicileTypesAutorises: typesAutorises } });
  return new EmpruntService(
    prisma as never,
    new RegularityService(prisma as never, new AuditService(), CONFIG_REGULARITE_TEST),
    config,
    new AuditService(),
    makeLoanRulesService(),
  );
}

interface RegulariteOpts {
  /** Preuve de paiement Parcoursup constatée (S-01b) ; vrai par défaut. */
  paiementConstate?: boolean;
}

async function makeSection() {
  return prisma.sectionBibliotheque.create({ data: { code: uid('SEC'), nom: 'Section test' } });
}

async function makeOuvrage(sectionId: string, exemplaires = 2) {
  return prisma.ouvrage.create({
    data: {
      titre: 'Ouvrage test',
      auteur: 'Auteur',
      editeur: 'Editeur',
      anneeEdition: 2020,
      cote: uid('COTE'),
      matieres: ['Éducation'],
      salle: 'S1',
      etagere: 'E1',
      nombreExemplaires: exemplaires,
      exemplairesDisponibles: exemplaires,
      sectionId,
    },
  });
}

/** Abonné ENSEIGNANT — type autorisé par défaut, pas besoin de fiche Etudiant. */
async function makeEnseignantAbonne() {
  const user = await prisma.utilisateur.create({
    data: { nom: 'Ens', prenom: 'Seignant', email: uid('ens') + '@t.local', motDePasseHash: 'x' },
  });
  const abonne = await prisma.abonne.create({
    data: { utilisateurId: user.id, typeAbonne: TypeAbonne.ENSEIGNANT, limiteEmprunts: 10, dureePretJours: 30 },
  });
  return { user, abonne };
}

/** Étudiant régulier par défaut (preuve de paiement Parcoursup en vigueur) + Abonne actif. */
async function makeEtudiantAbonne(opts: RegulariteOpts = {}) {
  const { paiementConstate = true } = opts;

  const user = await prisma.utilisateur.create({
    data: { nom: 'Etu', prenom: 'Diant', email: uid('etu') + '@t.local', motDePasseHash: 'x' },
  });
  const etudiant = await prisma.etudiant.create({
    data: { userId: user.id, dateNaissance: new Date(Date.UTC(2000, 0, 1)), matriculeUnique: uid('ISSEG') },
  });
  const filiere = await prisma.filiere.create({ data: { code: uid('F'), nom: 'Filiere test' } });
  const classe = await prisma.classe.create({
    data: { codeClasse: uid('C'), libelle: 'Classe test', niveau: 'L1', filiereId: filiere.id },
  });
  const annee = await prisma.anneeUniversitaire.create({
    data: { libelle: uid('AU'), dateDebut: new Date(Date.UTC(2026, 8, 1)), dateFin: new Date(Date.UTC(2027, 5, 1)) },
  });
  const inscription = await prisma.inscription.create({
    data: { etudiantId: etudiant.id, classeId: classe.id, anneeId: annee.id, estActive: true },
  });

  const agent = await prisma.utilisateur.create({
    data: { nom: 'Agent', prenom: 'Scol', email: uid('agent') + '@t.local', motDePasseHash: 'x' },
  });
  if (paiementConstate) {
    await constaterPaiementTest(
      prisma,
      { etudiantId: etudiant.id, anneeId: annee.id, classeId: inscription.classeId },
      agent.id,
    );
  }

  const abonne = await prisma.abonne.create({
    data: {
      utilisateurId: user.id,
      typeAbonne: TypeAbonne.ETUDIANT_L1_L2,
      limiteEmprunts: 3,
      dureePretJours: 14,
    },
  });

  return { user, etudiant, abonne };
}

beforeAll(() => {
  prisma = createTestPrisma();
});

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await truncateAll(prisma);

  const acteur = await prisma.utilisateur.create({
    data: {
      nom: 'Bibliothecaire',
      prenom: 'Acteur',
      email: `acteur-audit-${Date.now()}@isseg-test.local`,
      motDePasseHash: 'hash-non-significatif',
      estActif: true,
    },
  });
  acteurId = acteur.id;
});

describe('Intégration — EmpruntService (isseg_test)', () => {
  // ── Restriction prêt à domicile (décision métier 05/08/2026) ────────────────
  describe('restriction prêt à domicile (config BIBLIOTHEQUE_EMPRUNT_DOMICILE_TYPES_AUTORISES)', () => {
    it('étudiant régulier, config par défaut (ENSEIGNANT seul) : emprunt refusé', async () => {
      const service = makeService();
      const section = await makeSection();
      const ouvrage = await makeOuvrage(section.id, 2);
      const { user } = await makeEtudiantAbonne();

      await expect(
        service.create({ ouvrageId: ouvrage.id, emprunteurId: user.id }, acteurId),
      ).rejects.toBeInstanceOf(ForbiddenException);

      const ouvrageApres = await prisma.ouvrage.findUniqueOrThrow({ where: { id: ouvrage.id } });
      expect(ouvrageApres.exemplairesDisponibles).toBe(2);
      expect(await prisma.emprunt.count()).toBe(0);
    });

    it('ENSEIGNANT, config par défaut : emprunt créé', async () => {
      const service = makeService();
      const section = await makeSection();
      const ouvrage = await makeOuvrage(section.id, 2);
      const { user } = await makeEnseignantAbonne();

      const result = await service.create({ ouvrageId: ouvrage.id, emprunteurId: user.id }, acteurId);
      expect(result.statut).toBe(StatutEmprunt.EN_COURS);
    });

    it('étudiant régulier, config étendue à ETUDIANT_L1_L2 : emprunt créé sans changement de code', async () => {
      const service = makeService(['ENSEIGNANT', 'ETUDIANT_L1_L2']);
      const section = await makeSection();
      const ouvrage = await makeOuvrage(section.id, 2);
      const { user } = await makeEtudiantAbonne();

      const result = await service.create({ ouvrageId: ouvrage.id, emprunteurId: user.id }, acteurId);
      expect(result.statut).toBe(StatutEmprunt.EN_COURS);
    });
  });

  it('ENSEIGNANT : emprunt créé, exemplairesDisponibles décrémenté', async () => {
    const service = makeService();
    const section = await makeSection();
    const ouvrage = await makeOuvrage(section.id, 2);
    const { user, abonne } = await makeEnseignantAbonne();

    const result = await service.create({ ouvrageId: ouvrage.id, emprunteurId: user.id }, acteurId);

    expect(result.statut).toBe(StatutEmprunt.EN_COURS);
    expect(result.emprunteurId).toBe(user.id);

    const ouvrageApres = await prisma.ouvrage.findUniqueOrThrow({ where: { id: ouvrage.id } });
    expect(ouvrageApres.exemplairesDisponibles).toBe(1);
    expect(ouvrageApres.statut).toBe(StatutOuvrage.DISPONIBLE);

    void abonne;
  });

  it('dernier exemplaire : ouvrage passe EMPRUNTE', async () => {
    const service = makeService();
    const section = await makeSection();
    const ouvrage = await makeOuvrage(section.id, 1);
    const { user } = await makeEnseignantAbonne();

    await service.create({ ouvrageId: ouvrage.id, emprunteurId: user.id }, acteurId);

    const ouvrageApres = await prisma.ouvrage.findUniqueOrThrow({ where: { id: ouvrage.id } });
    expect(ouvrageApres.exemplairesDisponibles).toBe(0);
    expect(ouvrageApres.statut).toBe(StatutOuvrage.EMPRUNTE);
  });

  it('étudiant non régulier (aucune preuve de paiement), config étendue : emprunt refusé pour cause de régularité, pas de type', async () => {
    const service = makeService(['ENSEIGNANT', 'ETUDIANT_L1_L2']);
    const section = await makeSection();
    const ouvrage = await makeOuvrage(section.id, 2);
    const { user } = await makeEtudiantAbonne({ paiementConstate: false });

    await expect(
      service.create({ ouvrageId: ouvrage.id, emprunteurId: user.id }, acteurId),
    ).rejects.toBeInstanceOf(ForbiddenException);

    const ouvrageApres = await prisma.ouvrage.findUniqueOrThrow({ where: { id: ouvrage.id } });
    expect(ouvrageApres.exemplairesDisponibles).toBe(2);
    const empruntsCount = await prisma.emprunt.count();
    expect(empruntsCount).toBe(0);
  });

  it('quota atteint (10 emprunts en cours pour un ENSEIGNANT) : refus', async () => {
    const service = makeService();
    const section = await makeSection();
    const { user } = await makeEnseignantAbonne();

    for (let i = 0; i < 10; i++) {
      const o = await makeOuvrage(section.id, 1);
      await service.create({ ouvrageId: o.id, emprunteurId: user.id }, acteurId);
    }

    const ouvrageSupplementaire = await makeOuvrage(section.id, 1);
    await expect(
      service.create({ ouvrageId: ouvrageSupplementaire.id, emprunteurId: user.id }, acteurId),
    ).rejects.toBeInstanceOf(ConflictException);
  }, 30_000);

  it('aucun exemplaire disponible : refus', async () => {
    const service = makeService();
    const section = await makeSection();
    const ouvrage = await makeOuvrage(section.id, 1);
    const { user: user1 } = await makeEnseignantAbonne();
    const { user: user2 } = await makeEnseignantAbonne();

    await service.create({ ouvrageId: ouvrage.id, emprunteurId: user1.id }, acteurId);
    await expect(
      service.create({ ouvrageId: ouvrage.id, emprunteurId: user2.id }, acteurId),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('retour : exemplairesDisponibles réincrémenté, statut RETOURNE, retardJours calculé', async () => {
    const service = makeService();
    const section = await makeSection();
    const ouvrage = await makeOuvrage(section.id, 1);
    const { user } = await makeEnseignantAbonne();

    const emprunt = await service.create({ ouvrageId: ouvrage.id, emprunteurId: user.id }, acteurId);

    // Retour anticipé (dateRetourPrevue dans 30 jours) → pas de retard
    const retour = await service.retour(emprunt.id, acteurId);

    expect(retour.statut).toBe(StatutEmprunt.RETOURNE);
    expect(retour.retardJours).toBe(0);
    expect(retour.dateRetourEffectif).not.toBeNull();

    const ouvrageApres = await prisma.ouvrage.findUniqueOrThrow({ where: { id: ouvrage.id } });
    expect(ouvrageApres.exemplairesDisponibles).toBe(1);
    expect(ouvrageApres.statut).toBe(StatutOuvrage.DISPONIBLE);
  });

  it('retour en retard : dateRetourPrevue forcée dans le passé → retardJours > 0', async () => {
    const service = makeService();
    const section = await makeSection();
    const ouvrage = await makeOuvrage(section.id, 1);
    const { user } = await makeEnseignantAbonne();

    const emprunt = await service.create({ ouvrageId: ouvrage.id, emprunteurId: user.id }, acteurId);
    await prisma.emprunt.update({
      where: { id: emprunt.id },
      data: { dateRetourPrevue: new Date(Date.now() - 5 * 24 * 60 * 60 * 1000) },
    });

    const retour = await service.retour(emprunt.id, acteurId);
    expect(retour.retardJours).toBeGreaterThanOrEqual(5);
  });

  // ── Appels simultanés ─────────────────────────────────────────────────────
  describe('appels simultanés', () => {
    /** Répartit les issues ; tout refus doit être un conflit métier (409). */
    async function issues(appels: Array<Promise<unknown>>) {
      const resultats = await Promise.allSettled(appels);
      const refus = resultats.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
      for (const r of refus) expect(r.reason).toBeInstanceOf(ConflictException);
      return { reussis: resultats.length - refus.length, refuses: refus.length };
    }

    it('5 prêts du même exemplaire : un seul accordé, stock à zéro', async () => {
      const service = makeService();
      const ouvrage = await makeOuvrage((await makeSection()).id, 1);
      const abonnes = await Promise.all(Array.from({ length: 5 }, () => makeEnseignantAbonne()));

      const bilan = await issues(
        abonnes.map(({ user }) => service.create({ ouvrageId: ouvrage.id, emprunteurId: user.id }, acteurId)),
      );

      expect(bilan).toEqual({ reussis: 1, refuses: 4 });
      expect(await prisma.emprunt.count({ where: { ouvrageId: ouvrage.id } })).toBe(1);
      const apres = await prisma.ouvrage.findUniqueOrThrow({ where: { id: ouvrage.id } });
      expect(apres.exemplairesDisponibles).toBe(0);
      expect(apres.statut).toBe(StatutOuvrage.EMPRUNTE);
      expect(await prisma.auditLog.count({ where: { entity: 'Emprunt' } })).toBe(1);
    });

    it('3 prêts d’un ouvrage à 5 exemplaires : aucun décompte perdu', async () => {
      const service = makeService();
      const ouvrage = await makeOuvrage((await makeSection()).id, 5);
      const abonnes = await Promise.all(Array.from({ length: 3 }, () => makeEnseignantAbonne()));

      await issues(
        abonnes.map(({ user }) => service.create({ ouvrageId: ouvrage.id, emprunteurId: user.id }, acteurId)),
      );

      const apres = await prisma.ouvrage.findUniqueOrThrow({ where: { id: ouvrage.id } });
      expect(apres.exemplairesDisponibles).toBe(2);
      expect(apres.statut).toBe(StatutOuvrage.DISPONIBLE);
    });

    it('6 prêts d’un abonné plafonné à 2 : deux accordés, stock des refus intact', async () => {
      const service = makeService();
      const section = await makeSection();
      const { user, abonne } = await makeEnseignantAbonne();
      await prisma.abonne.update({ where: { id: abonne.id }, data: { limiteEmprunts: 2 } });
      const ouvrages = await Promise.all(Array.from({ length: 6 }, () => makeOuvrage(section.id, 1)));

      const bilan = await issues(
        ouvrages.map((o) => service.create({ ouvrageId: o.id, emprunteurId: user.id }, acteurId)),
      );

      expect(bilan).toEqual({ reussis: 2, refuses: 4 });
      expect(await prisma.emprunt.count({ where: { emprunteurId: user.id } })).toBe(2);
      expect(await prisma.ouvrage.count({ where: { exemplairesDisponibles: 1 } })).toBe(4);
    });

    it('3 retours du même prêt : un seul compté, un seul audit', async () => {
      const service = makeService();
      const ouvrage = await makeOuvrage((await makeSection()).id, 5);
      const prets: Array<{ id: string }> = [];
      for (let i = 0; i < 3; i += 1) {
        const { user } = await makeEnseignantAbonne();
        prets.push(await service.create({ ouvrageId: ouvrage.id, emprunteurId: user.id }, acteurId));
      }

      const bilan = await issues([1, 2, 3].map(() => service.retour(prets[0].id, acteurId)));

      expect(bilan).toEqual({ reussis: 1, refuses: 2 });
      const apres = await prisma.ouvrage.findUniqueOrThrow({ where: { id: ouvrage.id } });
      expect(apres.exemplairesDisponibles).toBe(3);
      expect(
        await prisma.auditLog.count({ where: { entity: 'Emprunt', entityId: prets[0].id, action: 'UPDATE' } }),
      ).toBe(1);
    });

    it('prêts, retours et ajout d’exemplaires mêlés : le stock reste exact', async () => {
      const service = makeService();
      const ouvrages = new OuvrageService(prisma as never, new AuditService());
      const ouvrage = await makeOuvrage((await makeSection()).id, 4);
      const abonnes = await Promise.all(Array.from({ length: 4 }, () => makeEnseignantAbonne()));
      const prets = await Promise.all(
        abonnes
          .slice(0, 2)
          .map(({ user }) => service.create({ ouvrageId: ouvrage.id, emprunteurId: user.id }, acteurId)),
      );

      await issues([
        ...prets.map((p) => service.retour(p.id, acteurId)),
        ...abonnes
          .slice(2)
          .map(({ user }) => service.create({ ouvrageId: ouvrage.id, emprunteurId: user.id }, acteurId)),
        ouvrages.update(ouvrage.id, { nombreExemplaires: 6 }, acteurId),
      ]);

      const apres = await prisma.ouvrage.findUniqueOrThrow({ where: { id: ouvrage.id } });
      const enCours = await prisma.emprunt.count({
        where: { ouvrageId: ouvrage.id, statut: StatutEmprunt.EN_COURS },
      });
      expect(enCours).toBe(2);
      expect(apres.exemplairesDisponibles).toBe(6 - enCours);
    });

    it('4 réservations identiques : une seule en attente, auditée une fois', async () => {
      const reservations = new ReservationService(prisma as never, new AuditService());
      const ouvrage = await makeOuvrage((await makeSection()).id, 1);
      await prisma.ouvrage.update({ where: { id: ouvrage.id }, data: { exemplairesDisponibles: 0 } });
      const { user, abonne } = await makeEnseignantAbonne();

      const bilan = await issues(
        [1, 2, 3, 4].map(() => reservations.create({ ouvrageId: ouvrage.id }, user.id)),
      );

      expect(bilan).toEqual({ reussis: 1, refuses: 3 });
      expect(await prisma.reservation.count({ where: { abonneId: abonne.id } })).toBe(1);
      expect(await prisma.auditLog.count({ where: { entity: 'Reservation', utilisateurId: user.id } })).toBe(1);
    });

    it('la base refuse une seconde réservation en attente, mais accepte une réservation close', async () => {
      const ouvrage = await makeOuvrage((await makeSection()).id, 1);
      const { abonne } = await makeEnseignantAbonne();
      const data = { ouvrageId: ouvrage.id, abonneId: abonne.id };
      const premiere = await prisma.reservation.create({ data });

      await expect(prisma.reservation.create({ data })).rejects.toMatchObject({ code: 'P2002' });
      await prisma.reservation.update({ where: { id: premiere.id }, data: { statut: 'ANNULEE' } });
      await expect(prisma.reservation.create({ data })).resolves.toBeDefined();
    });

    it('la base refuse un stock négatif ou supérieur au nombre d’exemplaires', async () => {
      const ouvrage = await makeOuvrage((await makeSection()).id, 1);
      for (const exemplairesDisponibles of [-1, 2]) {
        await expect(
          prisma.ouvrage.update({ where: { id: ouvrage.id }, data: { exemplairesDisponibles } }),
        ).rejects.toThrow('Ouvrage_exemplairesDisponibles_check');
      }
    });
  });

  // ── findAll — pagination (BACK-02-A) ────────────────────────────────────────
  describe('findAll — pagination', () => {
    const BIB = { id: 'bib-1', roles: ['BIBLIOTHECAIRE'] };

    /** Crée `n` emprunts pour un même enseignant (quota 10, donc n <= 10). */
    async function seedEmprunts(n: number) {
      const service = makeService();
      const section = await makeSection();
      const { user } = await makeEnseignantAbonne();
      for (let i = 0; i < n; i += 1) {
        const ouvrage = await makeOuvrage(section.id, 1);
        await service.create({ ouvrageId: ouvrage.id, emprunteurId: user.id }, acteurId);
      }
      return { service, user };
    }

    it('page par défaut : meta cohérent avec le nombre réel d’emprunts', async () => {
      const { service } = await seedEmprunts(3);

      const result = await service.findAll({ page: 1, limit: 20 }, BIB);

      expect(result.data).toHaveLength(3);
      expect(result.meta).toEqual({ total: 3, page: 1, limit: 20, totalPages: 1 });
    });

    it('dernière page partielle : reste des éléments, sans doublon entre les pages', async () => {
      const { service } = await seedEmprunts(5);

      const page1 = await service.findAll({ page: 1, limit: 2 }, BIB);
      const page3 = await service.findAll({ page: 3, limit: 2 }, BIB);

      expect(page1.data).toHaveLength(2);
      expect(page3.data).toHaveLength(1); // 5 = 2 + 2 + 1
      expect(page3.meta).toEqual({ total: 5, page: 3, limit: 2, totalPages: 3 });
      expect(page1.data.map((e) => e.id)).not.toContain(page3.data[0].id);
    });

    it('page au-delà du dernier index : data vide, meta.total inchangé', async () => {
      const { service } = await seedEmprunts(2);

      const result = await service.findAll({ page: 9, limit: 20 }, BIB);

      expect(result.data).toEqual([]);
      expect(result.meta.total).toBe(2);
    });

    it('pagination + filtre statut : meta.total ne compte que les lignes filtrées', async () => {
      const { service } = await seedEmprunts(3);
      const tous = await service.findAll({ page: 1, limit: 20 }, BIB);
      await service.retour(tous.data[0].id, acteurId); // 1 RETOURNE, 2 EN_COURS

      const enCours = await service.findAll(
        { page: 1, limit: 20, statut: StatutEmprunt.EN_COURS },
        BIB,
      );

      expect(enCours.meta.total).toBe(2);
      expect(enCours.data).toHaveLength(2);
    });

    it('scoping ETUDIANT préservé : meta.total ne compte que ses propres emprunts', async () => {
      const service = makeService(['ENSEIGNANT', 'ETUDIANT_L1_L2']);
      const section = await makeSection();

      const { user: ens } = await makeEnseignantAbonne();
      const ouvrageEns = await makeOuvrage(section.id, 1);
      await service.create({ ouvrageId: ouvrageEns.id, emprunteurId: ens.id }, acteurId);

      const { user: etu } = await makeEtudiantAbonne();
      const ouvrageEtu = await makeOuvrage(section.id, 1);
      await service.create({ ouvrageId: ouvrageEtu.id, emprunteurId: etu.id }, acteurId);

      // L'étudiant demande « tous » les emprunts : scoping forcé sur les siens.
      const vueEtudiant = await service.findAll(
        { page: 1, limit: 20, emprunteurId: ens.id },
        { id: etu.id, roles: ['ETUDIANT'] },
      );

      expect(vueEtudiant.meta.total).toBe(1);
      expect(vueEtudiant.data).toHaveLength(1);
      expect(vueEtudiant.data[0].emprunteurId).toBe(etu.id);

      // Le bibliothécaire voit bien les deux.
      const vueBib = await service.findAll({ page: 1, limit: 20 }, BIB);
      expect(vueBib.meta.total).toBe(2);
    });
  });

  // ── Audit métier (BACK-01, lot 3) — vérifié en base ───────────────────────

  describe('audit métier', () => {
    async function auditsDe(entityId: string) {
      return prisma.auditLog.findMany({
        where: { entity: 'Emprunt', entityId },
        orderBy: { createdAt: 'asc' },
      });
    }

    it('create : CREATE liant acteur réel et emprunt, l\'emprunteur restant un détail', async () => {
      const service = makeService();
      const section = await makeSection();
      const ouvrage = await makeOuvrage(section.id, 2);
      const { user } = await makeEnseignantAbonne();

      const emprunt = await service.create(
        { ouvrageId: ouvrage.id, emprunteurId: user.id },
        acteurId,
      );

      const audits = await auditsDe(emprunt.id);
      expect(audits).toHaveLength(1);
      expect(audits[0].action).toBe('CREATE');
      // L'acteur est le bibliothécaire, JAMAIS l'emprunteur.
      expect(audits[0].utilisateurId).toBe(acteurId);
      expect(audits[0].utilisateurId).not.toBe(user.id);
      expect(audits[0].details).toMatchObject({ emprunteurId: user.id });
    });

    it('retour : ajoute une entrée UPDATE au même emprunt', async () => {
      const service = makeService();
      const section = await makeSection();
      const ouvrage = await makeOuvrage(section.id, 2);
      const { user } = await makeEnseignantAbonne();

      const emprunt = await service.create(
        { ouvrageId: ouvrage.id, emprunteurId: user.id },
        acteurId,
      );
      await service.retour(emprunt.id, acteurId);

      const actions = (await auditsDe(emprunt.id)).map((a) => a.action);
      expect(actions).toEqual(['CREATE', 'UPDATE']);
    });

    it('ATOMICITÉ : un audit impossible annule l\'emprunt ET le décompte d\'exemplaires', async () => {
      const service = makeService();
      const section = await makeSection();
      const ouvrage = await makeOuvrage(section.id, 2);
      const { user } = await makeEnseignantAbonne();

      // Acteur inexistant : la clé étrangère de AuditLog échoue.
      await expect(
        service.create(
          { ouvrageId: ouvrage.id, emprunteurId: user.id },
          '00000000-0000-0000-0000-000000000000',
        ),
      ).rejects.toBeDefined();

      expect(await prisma.emprunt.count({ where: { ouvrageId: ouvrage.id } })).toBe(0);
      const apres = await prisma.ouvrage.findUniqueOrThrow({ where: { id: ouvrage.id } });
      // Le décompte d'exemplaires n'a pas bougé : la transaction entière a été annulée.
      expect(apres.exemplairesDisponibles).toBe(2);
    });

    it('un refus métier avant la transaction n\'écrit aucun audit', async () => {
      const service = makeService();
      const section = await makeSection();
      // L'ouvrage créé ici n'est pas celui qu'on demande : le refus doit venir
      // de l'identifiant inconnu, pas d'une table vide.
      await makeOuvrage(section.id, 2);
      const { user } = await makeEnseignantAbonne();

      // Ouvrage inexistant : refus avant toute écriture.
      await expect(
        service.create(
          { ouvrageId: '00000000-0000-0000-0000-000000000000', emprunteurId: user.id },
          acteurId,
        ),
      ).rejects.toBeDefined();

      expect(await prisma.auditLog.count({ where: { entity: 'Emprunt' } })).toBe(0);
    });
  });
});
