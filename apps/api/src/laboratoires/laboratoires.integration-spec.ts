import { randomUUID } from 'node:crypto';
import { ConflictException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../test/prisma-test-client';
import { AuditService } from '../common/audit/audit.service';
import { versIso } from '../emploi-du-temps/horaires';
import { NotificationsService } from '../notifications/notifications.service';
import { AccesService } from './acces.service';
import type { EnregistrerSeanceDto } from './dto/laboratoires.dto';
import { type Appelant, lireConfigLaboratoires } from './laboratoires.config';
import { LaboratoiresService } from './laboratoires.service';
import { SeancesTpService } from './seances-tp.service';
import { StocksService } from './stocks.service';

/** Laboratoires sur une vraie base : droits, stock, concurrence, annulations et bilan. */

const PAGE = { page: 1, limit: 100 };
const JOUR = '2026-12-01';
let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;

let prisma: PrismaClient;
let acces: AccesService;
let labos: LaboratoiresService;
let stocks: StocksService;
let seances: SeancesTpService;
let dga: Appelant;
let responsable: Appelant;
let autre: Appelant;
let laboId: string;
let ethanol: string;

async function compte(role: string, personnel = true): Promise<Appelant> {
  const { id } = await prisma.utilisateur.create({
    data: {
      nom: 'Sow',
      prenom: role,
      email: `${uid('u')}@t.local`,
      motDePasseHash: 'x',
      ...(personnel
        ? { personnel: { create: { matricule: uid('PERS'), poste: role, dateEmbauche: new Date('2020-01-01') } } }
        : {}),
    },
  });
  return { id, roles: [role] };
}

const entree = (quantite: string, user = responsable, cleIdempotence?: string) =>
  stocks.saisir(ethanol, { type: 'ENTREE', date: JOUR, quantite, cleIdempotence }, user);
const sortie = (quantite: string, user = responsable) =>
  stocks.saisir(ethanol, { type: 'SORTIE', date: JOUR, quantite, motif: 'Flacon cassé' }, user);
const stock = async () => (await stocks.detail(ethanol, dga)).stock;
const seance = (quantite?: string, plus: Partial<EnregistrerSeanceDto> = {}, user = responsable) =>
  seances.enregistrer(
    laboId,
    {
      date: JOUR,
      debut: '08:30',
      fin: '10:30',
      intitule: 'Dosage acide-base',
      effectif: 24,
      consommations: quantite ? [{ consommableId: ethanol, quantite }] : [],
      ...plus,
    },
    user,
  );

beforeAll(() => {
  prisma = createTestPrisma();
  const audit = new AuditService();
  acces = new AccesService(prisma as never, lireConfigLaboratoires({}));
  labos = new LaboratoiresService(prisma as never, audit, acces);
  stocks = new StocksService(
    prisma as never,
    audit,
    new NotificationsService(prisma as never, audit),
    acces,
  );
  seances = new SeancesTpService(prisma as never, audit, acces, stocks);
});

afterAll(() => prisma.$disconnect());

beforeEach(async () => {
  await truncateAll(prisma);
  dga = await compte('DGA_ETUDES');
  responsable = await compte('ENSEIGNANT');
  autre = await compte('ENSEIGNANT');
  laboId = (
    await labos.creer({ code: 'LAB-CHIM', libelle: 'Chimie', responsableId: responsable.id }, dga)
  ).id;
  ethanol = (await stocks.creer(laboId, { designation: 'Éthanol 96 %', unite: 'L', seuilAlerte: '2' }, responsable)).id;
});

describe('Laboratoire et droits', () => {
  it('le responsable tient le sien, un autre ne voit rien, la direction consulte', async () => {
    await labos.creer({ code: 'LAB-PHY', libelle: 'Physique' }, dga);
    const dg: Appelant = { id: autre.id, roles: ['DIRECTEUR_GENERAL'] };
    const codes = async (u: Appelant) => (await labos.lister(PAGE, u)).data.map((l) => [l.code, l.peutSaisir]);
    expect(await codes(dga)).toEqual([['LAB-CHIM', true], ['LAB-PHY', true]]);
    expect(await codes(dg)).toEqual([['LAB-CHIM', false], ['LAB-PHY', false]]);
    expect(await codes(responsable)).toEqual([['LAB-CHIM', true]]);
    expect(await codes(autre)).toEqual([]);

    await expect(labos.detail(laboId, autre)).rejects.toThrow(ForbiddenException);
    await expect(stocks.detail(ethanol, autre)).rejects.toThrow(ForbiddenException);
    await expect(stocks.listerMouvements(ethanol, PAGE, autre)).rejects.toThrow(ForbiddenException);
    await expect(seances.lister(laboId, PAGE, autre)).rejects.toThrow(ForbiddenException);
    await expect(labos.listerClasses(PAGE, autre)).rejects.toThrow(ForbiddenException);
    await expect(labos.bilan(laboId, { du: JOUR, au: JOUR }, autre)).rejects.toThrow(ForbiddenException);
    for (const u of [autre, dg]) {
      await expect(entree('1', u)).rejects.toThrow(ForbiddenException);
      await expect(seance(undefined, {}, u)).rejects.toThrow(ForbiddenException);
      await expect(
        labos.creerEquipement(laboId, { designation: 'Balance', quantite: 1, enPanne: 0 }, u),
      ).rejects.toThrow(ForbiddenException);
    }
    expect(await acces.resume(responsable)).toEqual({ gestion: false, consultation: true });
    expect(await acces.resume(autre)).toEqual({ gestion: false, consultation: false });
  });

  it('responsable membre du personnel, code unique, version ; désactivé, plus de saisie', async () => {
    const etudiant = await compte('ETUDIANT', false);
    await expect(
      labos.creer({ code: 'X', libelle: 'Autre', responsableId: etudiant.id }, dga),
    ).rejects.toThrow(/membre actif du personnel/);
    await expect(labos.creer({ code: 'LAB-CHIM', libelle: 'Autre' }, dga)).rejects.toThrow(/Ce code/);
    await entree('5');

    const fiche = { libelle: 'Chimie', responsableId: responsable.id, actif: false, version: 1 };
    expect(await labos.modifier(laboId, fiche, dga)).toMatchObject({ actif: false, version: 2, peutSaisir: false });
    await expect(labos.modifier(laboId, fiche, dga)).rejects.toThrow(ConflictException);
    await expect(entree('1')).rejects.toThrow(/désactivé/);
    await expect(seance('1')).rejects.toThrow(/désactivé/);
    expect((await stocks.listerMouvements(ethanol, PAGE, responsable)).meta.total).toBe(1);
  });
});

describe('Équipements', () => {
  it('pannes dans la quantité, désignation unique, sortie d’inventaire', async () => {
    const microscope = { designation: 'Microscope', quantite: 10, enPanne: 2 };
    await expect(labos.creerEquipement(laboId, { ...microscope, enPanne: 11 }, responsable)).rejects.toThrow(/dépasse/);
    const cree = await labos.creerEquipement(laboId, microscope, responsable);
    await expect(
      labos.creerEquipement(laboId, { ...microscope, designation: 'MICROSCOPE' }, responsable),
    ).rejects.toThrow(/figure déjà/);
    expect(await labos.detail(laboId, dga)).toMatchObject({ equipements: 1, equipementsEnPanne: 1 });

    const sorti = { ...microscope, quantite: 0, enPanne: 0, version: 1 };
    await expect(labos.modifierEquipement(cree.id, sorti, autre)).rejects.toThrow(ForbiddenException);
    await labos.modifierEquipement(cree.id, sorti, responsable);
    await expect(labos.modifierEquipement(cree.id, sorti, responsable)).rejects.toThrow(ConflictException);
    const total = async (etat?: 'SORTI') =>
      (await labos.listerEquipements(laboId, { ...PAGE, etat }, responsable)).meta.total;
    expect([await total(), await total('SORTI')]).toEqual([0, 1]);
    await expect(labos.creerEquipement(laboId, microscope, responsable)).rejects.toThrow(/sorti de l’inventaire/);
  });
});

describe('Stock', () => {
  it('suit les mouvements au millième, sans jamais devenir négatif', async () => {
    expect((await entree('2.5')).consommable.stock).toBe('2.5');
    expect((await sortie('0.125')).consommable.stock).toBe('2.375');
    await expect(sortie('2.376')).rejects.toThrow('Stock insuffisant pour « Éthanol 96 % » : 2.375 L disponible(s)');
    await expect(entree('0')).rejects.toThrow(/strictement positive/);
    await expect(
      stocks.saisir(ethanol, { type: 'SORTIE', date: JOUR, quantite: '1' }, responsable),
    ).rejects.toThrow(/motif/);
    const demain = versIso(new Date(Date.now() + 86_400_000));
    await expect(
      stocks.saisir(ethanol, { type: 'ENTREE', date: demain, quantite: '1' }, responsable),
    ).rejects.toThrow(/à venir/);
    expect(await stock()).toBe('2.375');
  });

  it('sorties simultanées : jamais plus que le stock', async () => {
    await entree('3');
    const essais = await Promise.allSettled(Array.from({ length: 5 }, () => sortie('1')));
    expect(essais.filter((e) => e.status === 'fulfilled')).toHaveLength(3);
    expect(await stock()).toBe('0');
  });

  it('un envoi rejoué ou simultané ne compte qu’une fois', async () => {
    const cle = randomUUID();
    const envois = await Promise.all([entree('4', responsable, cle), entree('4', responsable, cle)]);
    expect(envois[0].mouvement.id).toBe(envois[1].mouvement.id);
    await entree('4', responsable, cle);
    expect(await stock()).toBe('4');
    await expect(entree('4', dga, cle)).rejects.toThrow(/déjà utilisée/);
  });

  it('annulation : une fois, motivée, refusée si l’entrée est déjà consommée', async () => {
    const { mouvement } = await entree('3');
    const perte = await sortie('1');
    await expect(stocks.annuler(mouvement.id, { motif: 'Erreur' }, responsable)).rejects.toThrow(/insuffisant/);
    await stocks.annuler(perte.mouvement.id, { motif: 'Erreur' }, responsable);
    expect((await stocks.annuler(mouvement.id, { motif: 'Erreur' }, responsable)).consommable.stock).toBe('0');
    await expect(stocks.annuler(mouvement.id, { motif: 'Erreur' }, responsable)).rejects.toThrow(/déjà annulé/);
    await expect(stocks.annuler(randomUUID(), { motif: 'Erreur' }, dga)).rejects.toThrow(NotFoundException);
    const liste = async (inclureAnnules?: 'true') =>
      (await stocks.listerMouvements(ethanol, { ...PAGE, inclureAnnules }, dga)).meta.total;
    expect([await liste(), await liste('true')]).toEqual([0, 2]);
  });

  it('prévient le responsable au passage du seuil, une fois, sauf s’il saisit lui-même', async () => {
    const alertes = () => prisma.notification.count({ where: { destinataireId: responsable.id } });
    await entree('5');
    await sortie('1', dga);
    expect(await alertes()).toBe(0);
    await sortie('2', dga);
    await sortie('1', dga);
    expect(await alertes()).toBe(1);
    expect((await stocks.lister(laboId, { ...PAGE, sousSeuil: 'true' }, dga)).meta.total).toBe(1);
    expect((await labos.detail(laboId, dga)).consommablesSousSeuil).toBe(1);
    await entree('5');
    await sortie('5');
    expect(await alertes()).toBe(1);
  });

  it('désignation unique (sans casse, « % » compris) ; unité figée après un mouvement', async () => {
    const autreProduit = await stocks.creer(laboId, { designation: 'Éthanol 96 g', unite: 'kg' }, responsable);
    await expect(
      stocks.creer(laboId, { designation: 'éthanol 96 %', unite: 'L' }, responsable),
    ).rejects.toThrow(/existe déjà/);
    expect(autreProduit).toMatchObject({ stock: '0', seuilAlerte: null, sousSeuil: false });
    const fiche = { designation: 'Éthanol', unite: 'mL', version: 1 };
    expect(await stocks.modifier(ethanol, fiche, responsable)).toMatchObject({ unite: 'mL', seuilAlerte: null });
    await entree('1');
    await expect(
      stocks.modifier(ethanol, { ...fiche, unite: 'L', version: 2 }, responsable),
    ).rejects.toThrow(/unité ne change plus/);
    await expect(stocks.modifier(ethanol, fiche, responsable)).rejects.toThrow(ConflictException);
  });
});

describe('Séances et bilan', () => {
  it('la séance consomme le stock, ou n’est pas enregistrée', async () => {
    await entree('3');
    await expect(seance('3.5')).rejects.toThrow(/insuffisant/);
    expect(await prisma.seanceTp.count()).toBe(0);
    await expect(seance('1', { fin: '08:30' })).rejects.toThrow(/doit suivre/);
    await expect(seance('1', { classeId: randomUUID() })).rejects.toThrow('Classe introuvable');

    const tenue = await seance('1.5');
    expect(tenue).toMatchObject({
      date: JOUR,
      debut: '08:30',
      fin: '10:30',
      classe: null,
      consommations: [{ consommableId: ethanol, designation: 'Éthanol 96 %', unite: 'L', quantite: '1.5' }],
    });
    expect(await stock()).toBe('1.5');
    const [mouvement] = (await stocks.listerMouvements(ethanol, PAGE, dga)).data.filter((m) => m.type === 'SORTIE');
    expect(mouvement.seance?.id).toBe(tenue.id);
    await expect(stocks.annuler(mouvement.id, { motif: 'x' }, responsable)).rejects.toThrow(/annuler la séance/);
  });

  it('refuse le consommable d’un autre laboratoire', async () => {
    const physique = await labos.creer({ code: 'LAB-PHY', libelle: 'Physique' }, dga);
    const fil = await stocks.creer(physique.id, { designation: 'Fil', unite: 'm' }, dga);
    await stocks.saisir(fil.id, { type: 'ENTREE', date: JOUR, quantite: '9' }, dga);
    await expect(
      seance(undefined, { consommations: [{ consommableId: fil.id, quantite: '1' }] }),
    ).rejects.toThrow(/introuvable dans ce laboratoire/);
  });

  it('annulation unique qui rend le stock ; envoi rejoué sans doublon', async () => {
    await entree('3');
    const cleIdempotence = randomUUID();
    const [a, b] = await Promise.all([seance('1', { cleIdempotence }), seance('1', { cleIdempotence })]);
    expect(a.id).toBe(b.id);
    expect(await stock()).toBe('2');
    const essais = await Promise.allSettled([
      seances.annuler(a.id, { motif: 'Erreur' }, responsable),
      seances.annuler(a.id, { motif: 'Erreur' }, dga),
    ]);
    expect(essais.map((e) => e.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(await stock()).toBe('3');
    expect((await seances.lister(laboId, PAGE, dga)).meta.total).toBe(0);
  });

  it('bilan : séances, classes et consommations en vigueur dans la période', async () => {
    const filiere = await prisma.filiere.create({ data: { code: uid('F'), nom: 'Chimie' } });
    const classe = await prisma.classe.create({
      data: { codeClasse: 'CHI-L2', libelle: 'Chimie L2', niveau: 'L2', filiereId: filiere.id },
    });
    await labos.creerEquipement(laboId, { designation: 'Bec', quantite: 6, enPanne: 1 }, responsable);
    await entree('10');
    await seance('1', { classeId: classe.id });
    await seance('2', { classeId: classe.id, date: '2026-11-15', effectif: 20 });
    await seance(undefined, { effectif: 5, fin: '09:00' });
    await seance('3', { date: '2025-11-15' });
    await sortie('0.5');
    await seances.annuler((await seance('1')).id, { motif: 'Erreur' }, responsable);

    const bilan = await labos.bilan(laboId, { du: '2026-10-01', au: '2027-07-31' }, responsable);
    expect(bilan).toMatchObject({
      seances: 3,
      minutes: 270,
      participations: 49,
      parClasse: [
        { classe: { codeClasse: 'CHI-L2' }, seances: 2, participations: 44 },
        { classe: null, seances: 1, participations: 5 },
      ],
      consommables: [{ id: ethanol, entrees: '10', seances: '3', autresSorties: '0.5', stock: '3.5' }],
      consommablesTotal: 1,
      equipementsQuantite: 6,
      equipementsEnPanne: 1,
    });
    await expect(labos.bilan(laboId, { du: '2026-01-01', au: '2027-01-02' }, dga)).rejects.toThrow(/une année/);
    await expect(labos.bilan(laboId, { du: JOUR, au: '2026-11-30' }, dga)).rejects.toThrow(/doit suivre/);
  });

  it('chaque écriture laisse sa trace', async () => {
    await entree('3');
    await seances.annuler((await seance('1')).id, { motif: 'Erreur' }, responsable);
    const traces = await prisma.auditLog.findMany({ orderBy: { createdAt: 'asc' }, select: { entity: true, action: true } });
    expect(traces.map((t) => `${t.action} ${t.entity}`)).toEqual([
      'CREATE Laboratoire',
      'CREATE ConsommableLaboratoire',
      'CREATE MouvementConsommable',
      'CREATE SeanceTp',
      'UPDATE SeanceTp',
    ]);
  });
});
