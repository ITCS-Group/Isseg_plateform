import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../test/prisma-test-client';
import { PerimetreService } from '../academic/perimetre/perimetre.service';
import { AuditService } from '../common/audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import type { StorageService } from '../storage/storage.service';
import type { RegleAccesFichier } from '../storage/storage.types';
import type { MembreJurySaisiDto } from './dto/memoires.dto';
import { lireConfigMemoires } from './memoires.config';
import { MemoiresService } from './memoires.service';

/**
 * Mémoires de fin d'études (R-01) sur une vraie base : circuit complet, droits
 * selon le lien avec le mémoire, doublons (dont simultanés), jury, périmètres,
 * pièces, sujets proches (pg_trgm), historique et audit.
 */

const PAGE = { page: 1, limit: 20 };
const SUJET = 'Apprentissage de la lecture au primaire à Kindia';
const PASSE = '2026-01-15T09:00:00Z';

let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;
type Compte = { id: string; roles: string[] };
type Agent = Compte & { personnelId: string };

let prisma: PrismaClient;
let memoires: MemoiresService;
let regle: RegleAccesFichier;
let anneeId: string;
let filiereId: string;
let classeId: string;
let dga: Compte;
let encadrant: Agent;
let president: Agent;
let etudiant: Compte & { etudiantId: string };

async function compte(role: string): Promise<Compte> {
  const { id } = await prisma.utilisateur.create({
    data: { nom: uid('Nom'), prenom: 'P', email: uid('u') + '@t.local', motDePasseHash: 'x' },
  });
  const r = await prisma.role.upsert({ where: { nomRole: role }, update: {}, create: { nomRole: role } });
  await prisma.utilisateurRole.create({ data: { utilisateurId: id, roleId: r.id } });
  return { id, roles: [role] };
}

async function agent(role = 'ENSEIGNANT', actif = true): Promise<Agent> {
  const c = await compte(role);
  const { id } = await prisma.personnel.create({
    data: { userId: c.id, matricule: uid('MAT'), poste: 'Enseignant', dateEmbauche: new Date('2020-01-01'), actif },
  });
  return { ...c, personnelId: id };
}

async function nouvelEtudiant(classe = classeId, estActive = true) {
  const c = await compte('ETUDIANT');
  const { id } = await prisma.etudiant.create({
    data: { userId: c.id, matriculeUnique: uid('ISSEG'), dateNaissance: new Date('2002-01-01') },
  });
  await prisma.inscription.create({ data: { etudiantId: id, classeId: classe, anneeId, estActive } });
  return { ...c, etudiantId: id };
}

async function nouvelleClasse(departementId?: string) {
  const filiere = await prisma.filiere.create({ data: { code: uid('F'), nom: 'Lettres', departementId } });
  const classe = await prisma.classe.create({
    data: { codeClasse: uid('C'), libelle: 'M2', niveau: 'M2', filiereId: filiere.id },
  });
  return { filiereId: filiere.id, classeId: classe.id };
}

function service(env: Record<string, string> = {}): MemoiresService {
  const audit = new AuditService();
  const storage = {
    enregistrerRegleAcces: (_entity: string, r: RegleAccesFichier) => {
      regle = r;
    },
  } as unknown as StorageService;
  const s = new MemoiresService(
    prisma as never,
    audit,
    new NotificationsService(prisma as never, audit),
    new PerimetreService(prisma as never),
    storage,
    lireConfigMemoires(env),
  );
  s.onModuleInit();
  return s;
}

function fichier(entityId: string, deposeParId: string, entity = 'Memoire') {
  return prisma.fichierStocke.create({
    data: {
      cle: uid('2026/12/f') + '.pdf',
      pilote: 'local',
      nomOriginal: 'memoire.pdf',
      typeMime: 'application/pdf',
      taille: 10,
      sha256: 'c'.repeat(64),
      deposeParId,
      entity,
      entityId,
    },
  });
}

const jury = (): MembreJurySaisiDto[] => [
  { qualite: 'PRESIDENT', personnelId: president.personnelId },
  { qualite: 'ENCADRANT', personnelId: encadrant.personnelId },
  { qualite: 'RAPPORTEUR', nomExterne: 'R. Externe, Université X' },
];

async function valide(sujet = SUJET, qui = etudiant) {
  const m = await memoires.proposer({ sujet }, qui);
  return memoires.deciderSujet(
    m.id,
    { version: m.version, decision: 'VALIDE', encadrantId: encadrant.personnelId },
    dga,
  );
}

async function depose(m: { id: string; version: number }) {
  const f = await fichier(m.id, etudiant.id);
  return memoires.deposer(m.id, { version: m.version, fichierId: f.id }, etudiant);
}

async function programme(dateSoutenance = PASSE) {
  const d = await depose(await valide());
  const a = await memoires.donnerAvis(d.id, { version: d.version, avis: 'FAVORABLE' }, encadrant);
  return memoires.programmer(a.id, { version: a.version, dateSoutenance, lieu: 'Salle 1', jury: jury() }, dga);
}

async function resultat(m: { id: string; version: number }, r: 'ADMIS' | 'AJOURNE', motif?: string) {
  const pv = await fichier(m.id, dga.id);
  return memoires.saisirResultat(m.id, { version: m.version, resultat: r, fichierId: pv.id, motif }, dga);
}

const titres = async (c: Compte) =>
  (await prisma.notification.findMany({ where: { destinataireId: c.id }, orderBy: { createdAt: 'asc' } })).map(
    (n) => n.titre,
  );

beforeAll(() => {
  prisma = createTestPrisma();
});

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await truncateAll(prisma);
  memoires = service();
  anneeId = (
    await prisma.anneeUniversitaire.create({
      data: {
        libelle: '2026-2027',
        dateDebut: new Date('2026-10-01'),
        dateFin: new Date('2027-07-31'),
        estActive: true,
      },
    })
  ).id;
  ({ filiereId, classeId } = await nouvelleClasse());
  dga = await compte('DGA_ETUDES');
  encadrant = await agent();
  president = await agent();
  etudiant = await nouvelEtudiant();
});

describe('MemoiresService — circuit (R-01)', () => {
  it('sujet → manuscrit → corrections → autorisation → ajournement → nouveau tour → admis', async () => {
    let m = await memoires.proposer({ sujet: SUJET, encadrantSouhaite: 'Mme D.' }, etudiant);
    expect(m).toMatchObject({ statut: 'PROPOSE', tour: 1, version: 1, encadrant: null, encadrantSouhaite: 'Mme D.' });
    m = await memoires.deciderSujet(
      m.id,
      { version: 1, decision: 'VALIDE', encadrantId: encadrant.personnelId, coEncadrant: 'M. K., ONG Y' },
      dga,
    );
    expect(m).toMatchObject({ statut: 'VALIDE', coEncadrant: 'M. K., ONG Y' });
    expect(m.encadrant?.id).toBe(encadrant.personnelId);

    m = await depose(m);
    m = await memoires.donnerAvis(m.id, { version: m.version, avis: 'CORRECTIONS', motif: 'Chapitre 3' }, encadrant);
    expect(m).toMatchObject({ statut: 'VALIDE', tour: 2 });
    m = await depose(m);
    m = await memoires.donnerAvis(m.id, { version: m.version, avis: 'FAVORABLE' }, encadrant);
    expect(m.statut).toBe('AUTORISE');

    const seance = { dateSoutenance: PASSE, lieu: 'Salle 1', jury: jury() };
    m = await memoires.programmer(m.id, { version: m.version, ...seance }, dga);
    expect(m.jury.map((j) => [j.qualite, j.externe])).toEqual([
      ['PRESIDENT', false],
      ['RAPPORTEUR', true],
      ['ENCADRANT', false],
    ]);
    // La gestion retrouve les fiches choisies ; l'étudiant n'en reçoit que les noms.
    expect(m.jury.map((j) => j.personnelId)).toEqual([president.personnelId, null, encadrant.personnelId]);
    for (const membre of (await memoires.detail(m.id, etudiant)).jury) expect(membre).not.toHaveProperty('personnelId');
    m = await resultat(m, 'AJOURNE', 'Méthode à revoir');
    expect(m).toMatchObject({ statut: 'VALIDE', tour: 3 });

    m = await depose(m);
    m = await memoires.donnerAvis(m.id, { version: m.version, avis: 'FAVORABLE' }, encadrant);
    m = await memoires.programmer(m.id, { version: m.version, ...seance }, dga);
    m = await resultat(m, 'ADMIS');
    expect(m.statut).toBe('SOUTENU');
    expect(m.pieces.map((p) => [p.type, p.tour])).toEqual([
      ['MANUSCRIT', 1],
      ['MANUSCRIT', 2],
      ['PROCES_VERBAL', 2],
      ['MANUSCRIT', 3],
      ['PROCES_VERBAL', 3],
    ]);
    expect(m.historique).toHaveLength(m.version);
    expect(m.historique.find((e) => e.action === 'AJOURNEMENT')).toMatchObject({
      motif: 'Méthode à revoir',
      acteurId: dga.id,
    });
    // Le jury de chaque séance est conservé.
    expect(await prisma.membreJuryMemoire.count({ where: { memoireId: m.id } })).toBe(6);
    expect(await prisma.auditLog.count({ where: { entity: 'Memoire', entityId: m.id } })).toBe(m.version);

    expect(await titres(etudiant)).toEqual([
      'Sujet de mémoire validé',
      'Corrections demandées sur le mémoire',
      'Soutenance de mémoire autorisée',
      'Soutenance de mémoire programmée',
      'Mémoire ajourné',
      'Soutenance de mémoire autorisée',
      'Soutenance de mémoire reprogrammée',
      'Mémoire soutenu : admis',
    ]);
    expect(await titres(president)).toHaveLength(2);
    expect((await titres(dga))[0]).toBe('Sujet de mémoire proposé');
  });

  it('aucune étape ne se saute, une version périmée est refusée', async () => {
    const m = await valide();
    const v = m.version;
    await expect(memoires.donnerAvis(m.id, { version: v, avis: 'FAVORABLE' }, encadrant)).rejects.toThrow(
      ConflictException,
    );
    await expect(
      memoires.programmer(m.id, { version: v, dateSoutenance: PASSE, lieu: 'S', jury: jury() }, dga),
    ).rejects.toThrow(ConflictException);
    await expect(resultat(m, 'ADMIS')).rejects.toThrow(ConflictException);
    await expect(memoires.abandonner(m.id, { version: v - 1, motif: 'x' }, dga)).rejects.toThrow(/entre-temps/);
  });

  it('pas de résultat avant la date de la soutenance', async () => {
    const m = await programme('2999-01-01T09:00:00Z');
    await expect(resultat(m, 'ADMIS')).rejects.toThrow(/pas encore eu lieu/);
  });

  it('deux décisions simultanées : une seule passe', async () => {
    const m = await memoires.proposer({ sujet: SUJET }, etudiant);
    const essais = await Promise.allSettled([
      memoires.deciderSujet(m.id, { version: 1, decision: 'REFUSE', motif: 'Trop large' }, dga),
      memoires.deciderSujet(m.id, { version: 1, decision: 'VALIDE', encadrantId: encadrant.personnelId }, dga),
    ]);
    expect(essais.filter((e) => e.status === 'fulfilled')).toHaveLength(1);
    expect(await prisma.journalMemoire.count({ where: { memoireId: m.id } })).toBe(2);
  });
});

describe('MemoiresService — sujets sans doublon (R-01)', () => {
  it('même sujet, à l’écriture près : refusé tant que l’autre n’est ni refusé ni abandonné', async () => {
    const premier = await memoires.proposer({ sujet: SUJET }, etudiant);
    const autre = await nouvelEtudiant();
    const copie = { sujet: 'APPRENTISSAGE de la lecture, au primaire a Kindia.' };
    await expect(memoires.proposer(copie, autre)).rejects.toThrow(/déjà pris/);
    await memoires.deciderSujet(premier.id, { version: 1, decision: 'REFUSE', motif: 'Trop large' }, dga);
    expect((await memoires.proposer(copie, autre)).statut).toBe('PROPOSE');
    // Et l'étudiant refusé peut proposer un autre sujet.
    expect((await memoires.proposer({ sujet: 'Un tout autre sujet' }, etudiant)).statut).toBe('PROPOSE');
  });

  it('propositions simultanées du même sujet : une seule', async () => {
    const etudiants = [etudiant, await nouvelEtudiant(), await nouvelEtudiant()];
    const essais = await Promise.allSettled(etudiants.map((e) => memoires.proposer({ sujet: SUJET }, e)));
    expect(essais.filter((e) => e.status === 'fulfilled')).toHaveLength(1);
    for (const e of essais) if (e.status === 'rejected') expect(e.reason).toBeInstanceOf(ConflictException);
  });

  it('un mémoire ouvert par étudiant ; soutenu, il libère l’étudiant mais garde le sujet', async () => {
    const m = await programme();
    await expect(memoires.proposer({ sujet: 'Un tout autre sujet' }, etudiant)).rejects.toThrow(
      /déjà un mémoire en cours/,
    );
    await resultat(m, 'ADMIS');
    await expect(memoires.proposer({ sujet: SUJET }, await nouvelEtudiant())).rejects.toThrow(/déjà pris/);
    expect((await memoires.proposer({ sujet: 'Un tout autre sujet' }, etudiant)).statut).toBe('PROPOSE');
  });

  it('sujets proches : ordre des mots et accents ignorés, Bibliothèque comprise, sans nom d’étudiant', async () => {
    await memoires.proposer({ sujet: SUJET }, etudiant);
    const document = {
      type: 'MEMOIRE_MASTER' as const,
      anneeUniversitaire: '2019-2020',
      filiere: 'Lettres',
      niveau: 'M2',
      urlPdf: 'x',
      resume: 'x',
      auteurId: etudiant.etudiantId,
    };
    await prisma.documentAcademique.create({
      data: { ...document, titre: 'L’apprentissage de la lecture au primaire à Kindia', diffusionAutorisee: true },
    });
    await prisma.documentAcademique.create({
      data: { ...document, titre: 'La lecture au primaire à Kindia : apprentissage' },
    });
    const autre = await nouvelEtudiant();
    const chercher = (qui: Compte) => memoires.sujetsProches('Au primaire a Kindia, apprentissage de la lecture', qui);

    const vus = await chercher(autre);
    expect(vus[0]).toEqual({
      sujet: SUJET,
      annee: '2026-2027',
      filiere: 'Lettres',
      source: 'MEMOIRE',
      ressemblance: 100,
    });
    expect(vus.map((s) => s.source)).toEqual(['MEMOIRE', 'BIBLIOTHEQUE']);
    // Le document non diffusé n'apparaît qu'à qui décide des sujets.
    expect(await chercher(dga)).toHaveLength(3);
    expect(await memoires.sujetsProches('Gestion budgétaire des collèges ruraux', autre)).toEqual([]);

    const repertoire = await memoires.repertoire({ ...PAGE, q: 'KINDÍA' });
    expect(repertoire.data).toEqual([
      expect.objectContaining({ sujet: SUJET, statut: 'PROPOSE', annee: '2026-2027' }),
    ]);
    expect(JSON.stringify(repertoire)).not.toContain('Nom-');
  });
});

describe('MemoiresService — droits (R-01)', () => {
  it('proposition : étudiant inscrit cette année, ou gestion pour lui', async () => {
    const nonInscrit = await nouvelEtudiant(classeId, false);
    await expect(memoires.proposer({ sujet: SUJET }, nonInscrit)).rejects.toThrow(UnprocessableEntityException);
    await expect(memoires.proposer({ sujet: SUJET }, encadrant)).rejects.toThrow(UnprocessableEntityException);
    const autre = await nouvelEtudiant();
    await expect(memoires.proposer({ sujet: SUJET, etudiantId: autre.etudiantId }, etudiant)).rejects.toThrow(
      ForbiddenException,
    );
    const m = await memoires.proposer({ sujet: SUJET, etudiantId: autre.etudiantId }, dga);
    expect(m.etudiant.id).toBe(autre.etudiantId);
    expect(await titres(autre)).toEqual(['Sujet de mémoire proposé']);
  });

  it('chacun son rôle : l’étudiant ne décide pas, la gestion ne rend pas l’avis, un tiers ne voit rien', async () => {
    const propose = await memoires.proposer({ sujet: SUJET }, etudiant);
    const validation = { version: 1, decision: 'VALIDE' as const, encadrantId: encadrant.personnelId };
    await expect(memoires.deciderSujet(propose.id, validation, etudiant)).rejects.toThrow(ForbiddenException);
    const m = await depose(await memoires.deciderSujet(propose.id, validation, dga));
    for (const qui of [dga, etudiant]) {
      await expect(memoires.donnerAvis(m.id, { version: m.version, avis: 'FAVORABLE' }, qui)).rejects.toThrow(
        ForbiddenException,
      );
    }
    for (const tiers of [president, await nouvelEtudiant(), await compte('ADMIN'), await compte('SCOLARITE')]) {
      await expect(memoires.detail(m.id, tiers)).rejects.toThrow(NotFoundException);
      await expect(memoires.abandonner(m.id, { version: m.version, motif: 'x' }, tiers)).rejects.toThrow(
        NotFoundException,
      );
    }
  });

  it('sujet validé : reformulé par la gestion avec un motif, abandon constaté par elle', async () => {
    const m = await valide();
    const modification = { version: m.version, sujet: `${SUJET} et à Mamou` };
    await expect(memoires.modifier(m.id, modification, etudiant)).rejects.toThrow(ForbiddenException);
    await expect(memoires.modifier(m.id, modification, dga)).rejects.toThrow(BadRequestException);
    const apres = await memoires.modifier(m.id, { ...modification, motif: 'Terrain élargi' }, dga);
    expect(apres.sujet).toBe(`${SUJET} et à Mamou`);
    const abandon = { version: apres.version, motif: 'Départ' };
    await expect(memoires.abandonner(m.id, abandon, etudiant)).rejects.toThrow(ForbiddenException);
    expect((await memoires.abandonner(m.id, abandon, dga)).statut).toBe('ABANDONNE');
  });

  it('nouvel encadrant : l’ancien perd l’accès, le nouveau rend l’avis', async () => {
    const m = await depose(await valide());
    const change = await memoires.changerEncadrement(
      m.id,
      { version: m.version, encadrantId: president.personnelId, motif: 'Mission' },
      dga,
    );
    await expect(memoires.detail(m.id, encadrant)).rejects.toThrow(NotFoundException);
    expect((await memoires.encadres(PAGE, encadrant)).data).toEqual([]);
    expect((await memoires.detail(m.id, president)).estEncadrant).toBe(true);
    const avis = { version: change.version, avis: 'FAVORABLE' as const };
    expect((await memoires.donnerAvis(m.id, avis, president)).statut).toBe('AUTORISE');
  });

  it('périmètre : un chef de département ne voit, et ne décide si on l’y autorise, que chez lui', async () => {
    const chef = await agent('CHEF_DEPARTEMENT');
    const departement = await prisma.departement.create({
      data: { code: uid('D'), nom: uid('Dep'), description: 'D', directeurId: chef.personnelId },
    });
    const ici = await nouvelleClasse(departement.id);
    const chezLui = await memoires.proposer({ sujet: SUJET }, await nouvelEtudiant(ici.classeId));
    const ailleurs = await memoires.proposer({ sujet: 'Un tout autre sujet' }, etudiant);

    expect((await memoires.lister(PAGE, chef)).data.map((m) => m.id)).toEqual([chezLui.id]);
    expect((await memoires.lister({ ...PAGE, filiereId }, chef)).data).toEqual([]);
    expect((await memoires.lister(PAGE, dga)).meta.total).toBe(2);
    await expect(memoires.detail(ailleurs.id, chef)).rejects.toThrow(NotFoundException);
    const refus = { version: 1, decision: 'REFUSE' as const, motif: 'Trop large' };
    await expect(memoires.deciderSujet(chezLui.id, refus, chef)).rejects.toThrow(ForbiddenException);

    memoires = service({ MEMOIRES_ROLES_DECISION_SUJET: 'CHEF_DEPARTEMENT' });
    await expect(memoires.deciderSujet(ailleurs.id, refus, chef)).rejects.toThrow(NotFoundException);
    expect((await memoires.deciderSujet(chezLui.id, refus, chef)).statut).toBe('REFUSE');
  });
});

describe('MemoiresService — jury et pièces (R-01)', () => {
  it('jury : nombre, président unique, personnes distinctes, en poste, encadrant exact', async () => {
    const d = await depose(await valide());
    const a = await memoires.donnerAvis(d.id, { version: d.version, avis: 'FAVORABLE' }, encadrant);
    const inactif = await agent('ENSEIGNANT', false);
    const [pres, enc, rap] = jury();
    const refuses: Array<[MembreJurySaisiDto[], RegExp]> = [
      [[pres, enc], /3 membre/],
      [[{ ...pres, qualite: 'EXAMINATEUR' }, enc, rap], /un président/],
      [[pres, { ...enc, qualite: 'PRESIDENT' }, rap], /un président/],
      [[pres, { ...pres, qualite: 'EXAMINATEUR' }, rap], /deux fois/],
      [[pres, rap, { ...rap, nomExterne: 'r. externe - universite x' }], /deux fois/],
      [[pres, { qualite: 'EXAMINATEUR', personnelId: inactif.personnelId }, rap], /inconnue ou inactive/],
      [[{ ...enc, qualite: 'PRESIDENT' }, { ...pres, qualite: 'ENCADRANT' }, rap], /pas celui du mémoire/],
      [[pres, enc, { qualite: 'RAPPORTEUR' }], /soit personnelId, soit nomExterne/],
      [[pres, enc, { ...rap, personnelId: inactif.personnelId }], /soit personnelId, soit nomExterne/],
    ];
    for (const [membres, message] of refuses) {
      await expect(
        memoires.programmer(a.id, { version: a.version, dateSoutenance: PASSE, lieu: 'S', jury: membres }, dga),
      ).rejects.toThrow(message);
    }
    expect(await prisma.membreJuryMemoire.count()).toBe(0);
  });

  it('jury refixé : le membre retiré perd l’accès, le nouveau l’obtient', async () => {
    const m = await programme('2999-01-01T09:00:00Z');
    expect((await memoires.encadres(PAGE, president)).data.map((x) => x.id)).toEqual([m.id]);
    // Le détail dit à chacun s'il est l'encadrant : un membre du jury le lit sans l'être.
    expect((await memoires.detail(m.id, encadrant)).estEncadrant).toBe(true);
    for (const autre of [president, dga, etudiant]) {
      expect((await memoires.detail(m.id, autre)).estEncadrant).toBe(false);
    }
    const remplacant = await agent();
    const membres = jury();
    membres[0] = { qualite: 'PRESIDENT', personnelId: remplacant.personnelId };
    await memoires.programmer(m.id, { version: m.version, dateSoutenance: PASSE, lieu: 'S', jury: membres }, dga);
    await expect(memoires.detail(m.id, president)).rejects.toThrow(NotFoundException);
    expect((await memoires.encadres(PAGE, president)).data).toEqual([]);
    expect((await memoires.detail(m.id, remplacant)).jury).toHaveLength(3);
  });

  it('fichiers : manuscrit lu par les personnes liées, procès-verbal jamais par l’étudiant', async () => {
    const m = await resultat(await programme(), 'ADMIS');
    const lire = async (qui: Compte, type: string) => {
      const piece = m.pieces.find((p) => p.type === type);
      const f = await prisma.fichierStocke.findUniqueOrThrow({ where: { id: piece?.fichierId } });
      return regle(qui as never, f as never);
    };
    for (const qui of [dga, encadrant, president]) {
      expect(await lire(qui, 'MANUSCRIT')).toBe(true);
      expect(await lire(qui, 'PROCES_VERBAL')).toBe(true);
    }
    expect(await lire(etudiant, 'MANUSCRIT')).toBe(true);
    expect(await lire(etudiant, 'PROCES_VERBAL')).toBe(false);
    expect(await lire(await compte('ADMIN'), 'MANUSCRIT')).toBe(false);

    const vu = await memoires.detail(m.id, etudiant);
    expect(vu.pieces.map((p) => p.type)).toEqual(['MANUSCRIT']);
    expect(vu.historique.every((e) => e.acteurId === undefined)).toBe(true);
    const libre = await fichier(m.id, etudiant.id);
    expect(await regle(dga as never, libre as never)).toBe(false);
  });

  it('manuscrit : fichier de l’auteur du dépôt, pour ce mémoire, une seule fois', async () => {
    const m = await valide();
    const essai = async (f: { id: string }, message: RegExp) =>
      expect(memoires.deposer(m.id, { version: m.version, fichierId: f.id }, etudiant)).rejects.toThrow(message);
    await essai(await fichier(m.id, dga.id), /introuvable parmi vos dépôts/);
    await essai(await fichier('autre', etudiant.id), /doit être déposé pour ce mémoire/);
    const bon = await fichier(m.id, etudiant.id);
    const d = await memoires.deposer(m.id, { version: m.version, fichierId: bon.id }, etudiant);
    await expect(memoires.deposer(m.id, { version: d.version, fichierId: bon.id }, etudiant)).rejects.toThrow(
      /déjà joint/,
    );
  });
});
