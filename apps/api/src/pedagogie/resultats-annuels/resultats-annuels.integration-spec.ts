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
import { PerimetreService } from '../../academic/perimetre/perimetre.service';
import { AuditService } from '../../common/audit/audit.service';
import { ParametresCalculService } from './parametres-calcul.service';
import { ResultatsAnnuelsService } from './resultats-annuels.service';

/**
 * Résultats annuels (N-07) sur une vraie base : paramètres et maquettes saisis
 * par la DGA Études, lots publiés (N-04), rattrapage, périmètre (B-03),
 * progression vers l'objectif de crédits et journal des consultations.
 */

let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;

let prisma: PrismaClient;
let parametres: ParametresCalculService;
let resultats: ResultatsAnnuelsService;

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

async function annee(debut: number) {
  return prisma.anneeUniversitaire.create({
    data: {
      libelle: uid(`AU${debut}`),
      dateDebut: new Date(Date.UTC(debut, 8, 1)),
      dateFin: new Date(Date.UTC(debut + 1, 5, 1)),
    },
  });
}

async function publier(coursClasseId: string, anneeId: string, session: SessionNotes) {
  await prisma.lotNotes.upsert({
    where: { coursClasseId_anneeId_session: { coursClasseId, anneeId, session } },
    update: { etapeCourante: EtapeCircuitNotes.PUBLIE, publieLe: new Date() },
    create: {
      coursClasseId,
      anneeId,
      session,
      etapeCourante: EtapeCircuitNotes.PUBLIE,
      publieLe: new Date(),
    },
  });
}

/**
 * Département dirigé par `chefDep`, une classe et deux cours :
 * - C1 (coefficient 2, 6 crédits) : CC et EXAMEN, épreuve de rattrapage ;
 * - C2 (coefficient 1, 4 crédits) : EXAMEN seul, lot normal en saisie.
 * Deux étudiants, Alpha (12/15 et 13) et Bah (8/9 et 11).
 */
async function scenario() {
  const dga = await compte(['DGA_ETUDES']);
  const chefDep = await compte(['CHEF_DEPARTEMENT']);
  const autreChef = await compte(['CHEF_DEPARTEMENT']);
  const titulaire = await compte(['ENSEIGNANT']);

  const ficheChef = await fiche(chefDep.id);
  const ficheAutre = await fiche(autreChef.id);
  const ficheTitulaire = await fiche(titulaire.id);
  const departement = await prisma.departement.create({
    data: { code: uid('D'), nom: 'Dép', description: 'd', directeurId: ficheChef.id },
  });
  await prisma.departement.create({
    data: { code: uid('D'), nom: 'Autre', description: 'd', directeurId: ficheAutre.id },
  });
  const filiere = await prisma.filiere.create({
    data: { code: uid('F'), nom: 'Fil', departementId: departement.id },
  });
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
        titre: code,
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
  const c1ratt = await epreuve(c1.id, TypeEpreuve.RATTRAPAGE);
  const c2ex = await epreuve(c2.id, TypeEpreuve.EXAMEN);

  const anneeCourante = await annee(2026);
  const etudiant = async (nom: string) => {
    const c = await compte(['ETUDIANT'], nom);
    const e = await prisma.etudiant.create({
      data: { userId: c.id, matriculeUnique: uid('MU'), dateNaissance: new Date(Date.UTC(2000, 0, 1)) },
    });
    const inscription = await prisma.inscription.create({
      data: { etudiantId: e.id, classeId: classe.id, anneeId: anneeCourante.id },
    });
    return { compte: c, etudiant: e, inscription };
  };
  const alpha = await etudiant('Alpha');
  const bah = await etudiant('Bah');
  const noter = (epreuveId: string, inscriptionId: string, noteBrute: number) =>
    prisma.noteEtudiant.create({ data: { epreuveId, inscriptionId, noteBrute } });
  await noter(c1cc.id, alpha.inscription.id, 12);
  await noter(c1ex.id, alpha.inscription.id, 15);
  await noter(c2ex.id, alpha.inscription.id, 13);
  await noter(c1cc.id, bah.inscription.id, 8);
  await noter(c1ex.id, bah.inscription.id, 9);
  await noter(c2ex.id, bah.inscription.id, 11);

  await publier(c1.id, anneeCourante.id, SessionNotes.NORMALE);
  await prisma.lotNotes.create({ data: { coursClasseId: c2.id, anneeId: anneeCourante.id } });

  return { dga, chefDep, autreChef, titulaire, filiere, classe, c1, c2, c1ratt, anneeCourante, alpha, bah };
}

type Scenario = Awaited<ReturnType<typeof scenario>>;

async function saisirParametres(s: Scenario) {
  await parametres.enregistrer(
    s.filiere.id,
    s.anneeCourante.id,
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
    s.dga,
  );
  await parametres.enregistrerMaquette(s.c1.id, { coefficient: 2, credits: 6 }, s.dga);
  await parametres.enregistrerMaquette(s.c2.id, { coefficient: 1, credits: 4 }, s.dga);
}

const page = (anneeId: string) => ({ anneeId, page: 1, limit: 20 });

beforeAll(() => {
  prisma = createTestPrisma();
  const audit = new AuditService();
  parametres = new ParametresCalculService(prisma as never, audit);
  resultats = new ResultatsAnnuelsService(
    prisma as never,
    audit,
    new PerimetreService(prisma as never),
    parametres,
    { creditsObjectifDiplome: 129 },
  );
});

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await truncateAll(prisma);
});

describe('Intégration — résultats annuels (N-07)', () => {
  it('sans paramètres saisis : 409, aucune valeur par défaut (D-03)', async () => {
    const s = await scenario();
    await expect(resultats.resultatsClasse(s.classe.id, page(s.anneeCourante.id), s.dga)).rejects.toThrow(
      ConflictException,
    );
  });

  it('cours publié sans maquette : 409 qui nomme le cours', async () => {
    const s = await scenario();
    await saisirParametres(s);
    await prisma.maquetteCoursClasse.delete({ where: { coursClasseId: s.c1.id } });
    await expect(resultats.resultatsClasse(s.classe.id, page(s.anneeCourante.id), s.dga)).rejects.toThrow(
      /A-C1/,
    );
  });

  it('lot en attente, publication, dette puis rattrapage publié', async () => {
    const s = await scenario();
    await saisirParametres(s);

    // C2 non publié : résultat incomplet, aucune moyenne générale.
    let classe = await resultats.resultatsClasse(s.classe.id, page(s.anneeCourante.id), s.dga);
    expect(classe.meta.total).toBe(2);
    expect(classe.data.map((r) => [r.nom, r.complet, r.moyenneGenerale, r.creditsValides])).toEqual([
      ['Alpha', false, null, 6],
      ['Bah', false, null, 0],
    ]);

    await publier(s.c2.id, s.anneeCourante.id, SessionNotes.NORMALE);
    classe = await resultats.resultatsClasse(s.classe.id, page(s.anneeCourante.id), s.dga);
    // Alpha : C1 (12 + 2×15)/3 = 14, C2 13 → (14×2 + 13)/3 = 13,67.
    // Bah : C1 (8 + 2×9)/3 = 8,67 (dette), C2 11 → (8,67×2 + 11)/3 = 9,45.
    expect(
      classe.data.map((r) => [r.nom, r.moyenneGenerale, r.mention, r.creditsValides, r.nombreDettes]),
    ).toEqual([
      ['Alpha', 13.67, 'Passable', 10, 0],
      ['Bah', 9.45, null, 4, 1],
    ]);

    let bah = await resultats.resultatEtudiant(s.bah.etudiant.id, s.anneeCourante.id, s.dga);
    expect(bah.dettes.map((d) => d.coursClasseId)).toEqual([s.c1.id]);

    // Note de rattrapage saisie : sans effet tant que son lot n'est pas publié.
    await prisma.noteEtudiant.create({
      data: { epreuveId: s.c1ratt.id, inscriptionId: s.bah.inscription.id, noteBrute: 12 },
    });
    bah = await resultats.resultatEtudiant(s.bah.etudiant.id, s.anneeCourante.id, s.dga);
    expect(bah.nombreDettes).toBe(1);

    await publier(s.c1.id, s.anneeCourante.id, SessionNotes.RATTRAPAGE);
    bah = await resultats.resultatEtudiant(s.bah.etudiant.id, s.anneeCourante.id, s.dga);
    const c1 = bah.cours.find((c) => c.coursClasseId === s.c1.id);
    expect(c1).toMatchObject({
      statut: 'VALIDE',
      moyenneSessionNormale: 8.67,
      noteRattrapage: 12,
      rattrapageApplique: true,
      moyenne: 12,
      creditsAcquis: 6,
    });
    // (12×2 + 11)/3 = 11,67.
    expect(bah).toMatchObject({
      moyenneGenerale: 11.67,
      mention: 'Passable',
      creditsValides: 10,
      dettes: [],
    });
  });

  it('progression : crédits cumulés, année antérieure sans paramètres signalée', async () => {
    const s = await scenario();
    await saisirParametres(s);
    await publier(s.c2.id, s.anneeCourante.id, SessionNotes.NORMALE);
    const anterieure = await annee(2025);
    await prisma.inscription.create({
      data: { etudiantId: s.alpha.etudiant.id, classeId: s.classe.id, anneeId: anterieure.id },
    });

    const moi = await resultats.mesResultats(undefined, s.alpha.compte);
    expect(moi.anneeId).toBe(s.anneeCourante.id);
    expect(moi.progression).toEqual({
      creditsCumules: 10,
      creditsObjectifDiplome: 129,
      anneesNonCalculees: [anterieure.libelle],
    });
    await expect(resultats.mesResultats(anterieure.id, s.alpha.compte)).rejects.toThrow(ConflictException);
  });

  it('épreuve notée une autre année seulement : elle ne compte pas cette année', async () => {
    const s = await scenario();
    await saisirParametres(s);
    await publier(s.c2.id, s.anneeCourante.id, SessionNotes.NORMALE);
    const avant = await resultats.mesResultats(undefined, s.alpha.compte);

    // Même classe, année précédente : un examen de plus en C1, jamais noté cette
    // année. Compté à tort, il rendrait le cours incomplet.
    const anterieure = await annee(2025);
    const ancienne = await prisma.inscription.create({
      data: { etudiantId: s.alpha.etudiant.id, classeId: s.classe.id, anneeId: anterieure.id },
    });
    const ancienExamen = await prisma.epreuve.create({
      data: { coursClasseId: s.c1.id, type: TypeEpreuve.EXAMEN },
    });
    await prisma.noteEtudiant.create({
      data: { epreuveId: ancienExamen.id, inscriptionId: ancienne.id, noteBrute: 5 },
    });

    const apres = await resultats.mesResultats(undefined, s.alpha.compte);
    expect(apres.cours).toEqual(avant.cours);
    expect(apres.moyenneGenerale).toBe(13.67);

    // Notée cette année pour un seul étudiant, elle devient organisée pour tous.
    await prisma.noteEtudiant.create({
      data: { epreuveId: ancienExamen.id, inscriptionId: s.bah.inscription.id, noteBrute: 10 },
    });
    const incomplet = await resultats.mesResultats(undefined, s.alpha.compte);
    expect(incomplet.cours.find((c) => c.coursClasseId === s.c1.id)?.statut).toBe('INCOMPLET');
  });

  it('les notes de la classe ne sont pas lues pour un seul étudiant', async () => {
    const s = await scenario();
    await saisirParametres(s);
    const lectures = jest.spyOn(prisma.noteEtudiant, 'findMany');
    try {
      await resultats.mesResultats(undefined, s.alpha.compte);
      expect(lectures).toHaveBeenCalledTimes(1);
      expect(lectures.mock.calls[0][0]?.where?.inscriptionId).toEqual({ in: [s.alpha.inscription.id] });
    } finally {
      lectures.mockRestore();
    }
  });

  it('sans dossier étudiant ou sans inscription : 404 distincts', async () => {
    const s = await scenario();
    await expect(resultats.mesResultats(undefined, s.dga)).rejects.toThrow(/Aucun dossier étudiant/);
    const sansInscription = await compte(['ETUDIANT']);
    await prisma.etudiant.create({
      data: { userId: sansInscription.id, dateNaissance: new Date(Date.UTC(2001, 0, 1)) },
    });
    await expect(resultats.mesResultats(undefined, sansInscription)).rejects.toThrow(/Aucune inscription/);
    await expect(resultats.mesResultats('autre-annee', s.alpha.compte)).rejects.toThrow(/Aucune inscription/);
  });

  it('périmètre : chef de son département oui, autre chef et enseignant non', async () => {
    const s = await scenario();
    await saisirParametres(s);

    await expect(
      resultats.resultatsClasse(s.classe.id, page(s.anneeCourante.id), s.chefDep),
    ).resolves.toMatchObject({ meta: { total: 2 } });
    for (const intrus of [s.autreChef, s.titulaire, { id: s.dga.id, roles: ['ADMIN'] }]) {
      await expect(resultats.resultatsClasse(s.classe.id, page(s.anneeCourante.id), intrus)).rejects.toThrow(
        NotFoundException,
      );
      await expect(
        resultats.resultatEtudiant(s.alpha.etudiant.id, s.anneeCourante.id, intrus),
      ).rejects.toThrow(NotFoundException);
    }
  });

  it('journal : paramètres et maquettes audités, consultations tracées', async () => {
    const s = await scenario();
    await saisirParametres(s);
    await resultats.resultatsClasse(s.classe.id, page(s.anneeCourante.id), s.chefDep);
    await resultats.resultatEtudiant(s.alpha.etudiant.id, s.anneeCourante.id, s.dga);
    await resultats.mesResultats(undefined, s.bah.compte);

    const journal = await prisma.auditLog.findMany({
      orderBy: { createdAt: 'asc' },
      select: { action: true, entity: true, entityId: true, utilisateurId: true },
    });
    expect(journal).toEqual(
      expect.arrayContaining([
        {
          action: 'CREATE',
          entity: 'ParametresCalculResultats',
          entityId: expect.any(String),
          utilisateurId: s.dga.id,
        },
        {
          action: 'CREATE',
          entity: 'MaquetteCoursClasse',
          entityId: expect.any(String),
          utilisateurId: s.dga.id,
        },
        { action: 'READ', entity: 'Classe', entityId: s.classe.id, utilisateurId: s.chefDep.id },
        { action: 'READ', entity: 'Etudiant', entityId: s.alpha.etudiant.id, utilisateurId: s.dga.id },
        { action: 'READ', entity: 'Etudiant', entityId: s.bah.etudiant.id, utilisateurId: s.bah.compte.id },
      ]),
    );
  });
});
