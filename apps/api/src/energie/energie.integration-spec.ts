import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PrismaClient, TypeLocal, TypeReleveCarburant } from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../test/prisma-test-client';
import { AuditService } from '../common/audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { lireConfigEnergie } from './energie.config';
import { EnergieService } from './energie.service';
import type { SaisirReleveCarburantDto } from './dto/energie.dto';

/**
 * Énergie (MB-02) sur une vraie base : groupes, relevés et livraisons,
 * niveau courant, alerte de niveau bas envoyée une seule fois puis réarmée,
 * annulation motivée, bilan de période, journal des coupures, contraintes
 * CHECK, audit.
 */

let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;
const PAGE = { page: 1, limit: 20 };

let prisma: PrismaClient;
let audit: AuditService;
let notifications: NotificationsService;
let energie: EnergieService;

type Compte = { id: string; roles: string[] };

async function compte(roles: string[]): Promise<Compte> {
  const user = await prisma.utilisateur.create({
    data: { nom: 'N', prenom: 'P', email: uid('u') + '@t.local', motDePasseHash: 'x' },
  });
  for (const nomRole of roles) {
    const role = await prisma.role.upsert({ where: { nomRole }, update: {}, create: { nomRole } });
    await prisma.utilisateurRole.create({ data: { utilisateurId: user.id, roleId: role.id } });
  }
  return { id: user.id, roles };
}

function service(env: Record<string, string> = {}): EnergieService {
  return new EnergieService(prisma as never, audit, notifications, lireConfigEnergie(env));
}

const ilYa = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const niveau = (litres: string, minutes: number): SaisirReleveCarburantDto => ({
  type: TypeReleveCarburant.NIVEAU,
  releveLe: ilYa(minutes),
  niveauLitres: litres,
});
const livraison = (quantite: string, apres: string, minutes: number): SaisirReleveCarburantDto => ({
  type: TypeReleveCarburant.APPROVISIONNEMENT,
  releveLe: ilYa(minutes),
  quantiteLitres: quantite,
  niveauLitres: apres,
  montant: '2400000',
  fournisseur: 'Station Kaloum',
});

async function scenario() {
  const charge = await compte(['CHARGE_TRAVAUX']);
  const daf = await compte(['DAF']);
  const admin = await compte(['ADMIN']);
  const local = await prisma.local.create({
    data: { code: uid('B1-GE'), batiment: 'Bâtiment A', libelle: 'Local technique', type: TypeLocal.AUTRE },
  });
  const groupe = await energie.creerGroupe(
    {
      code: uid('GE').toUpperCase().slice(0, 30),
      libelle: 'Groupe A',
      localId: local.id,
      capaciteLitres: '500',
    },
    admin,
  );
  return { charge, daf, admin, local, groupe };
}

const alertes = (groupeId: string) =>
  prisma.notification.findMany({ where: { entity: 'GroupeElectrogene', entityId: groupeId } });

beforeAll(() => {
  prisma = createTestPrisma();
  audit = new AuditService();
  notifications = new NotificationsService(prisma as never, audit);
});

beforeEach(async () => {
  await truncateAll(prisma);
  energie = service();
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('Intégration — groupes électrogènes et relevés (MB-02)', () => {
  it('groupe créé sans relevé : seuil effectif à 25 % de la capacité, aucun niveau, audit', async () => {
    const { groupe } = await scenario();
    expect(groupe).toMatchObject({
      capaciteLitres: '500.00',
      seuilAlerteLitres: null,
      seuilEffectifLitres: '125.00',
      niveauActuelLitres: null,
      alerteActive: false,
      actif: true,
      version: 1,
    });
    expect(await prisma.auditLog.count({ where: { entity: 'GroupeElectrogene', entityId: groupe.id } })).toBe(
      1,
    );
  });

  it('code en double : 409 ; seuil au-delà de la capacité : 400 ; local inconnu : 404', async () => {
    const { groupe, admin, local } = await scenario();
    const base = { libelle: 'Autre', capaciteLitres: '300' };
    await expect(energie.creerGroupe({ ...base, code: groupe.code }, admin)).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(
      energie.creerGroupe({ ...base, code: 'GE-X', seuilAlerteLitres: '300' }, admin),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      energie.creerGroupe({ ...base, code: 'GE-Y', localId: '550e8400-e29b-41d4-a716-446655440000' }, admin),
    ).rejects.toBeInstanceOf(NotFoundException);
    await prisma.local.update({ where: { id: local.id }, data: { actif: false } });
    await expect(
      energie.creerGroupe({ ...base, code: 'GE-Z', localId: local.id }, admin),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('alerte de niveau bas : une seule notification tant que le niveau reste bas, réarmée après une livraison', async () => {
    const { groupe, charge, daf, admin } = await scenario();

    const r1 = await energie.saisirReleve(groupe.id, niveau('300', 300), charge);
    expect(r1.groupe).toMatchObject({ niveauActuelLitres: '300.00', alerteActive: false });
    expect(await alertes(groupe.id)).toHaveLength(0);

    const r2 = await energie.saisirReleve(groupe.id, niveau('100', 200), charge);
    expect(r2.groupe).toMatchObject({ niveauActuelLitres: '100.00', alerteActive: true });
    const premieres = await alertes(groupe.id);
    // Rôles d'alerte (CHARGE_TRAVAUX, DAF), sauf l'auteur du relevé.
    expect(premieres.map((n) => n.destinataireId)).toEqual([daf.id]);
    expect(premieres[0].titre).toContain(groupe.code);
    expect(premieres[0].message).toContain('100.00 L');
    expect(premieres.map((n) => n.destinataireId)).not.toContain(admin.id);

    await energie.saisirReleve(groupe.id, niveau('80', 100), charge);
    expect(await alertes(groupe.id)).toHaveLength(1);

    const r4 = await energie.saisirReleve(groupe.id, livraison('300', '380', 50), charge);
    expect(r4.groupe).toMatchObject({ niveauActuelLitres: '380.00', alerteActive: false });

    await energie.saisirReleve(groupe.id, niveau('120', 10), charge);
    expect(await alertes(groupe.id)).toHaveLength(2);
  });

  it('relevé antidaté : le niveau courant reste celui du relevé le plus récent', async () => {
    const { groupe, charge } = await scenario();
    await energie.saisirReleve(groupe.id, niveau('400', 60), charge);
    const ancien = await energie.saisirReleve(groupe.id, niveau('50', 600), charge);
    expect(ancien.groupe).toMatchObject({ niveauActuelLitres: '400.00', alerteActive: false });
    expect(await alertes(groupe.id)).toHaveLength(0);
  });

  it('annulation motivée : relevé conservé, niveau et alerte recalculés, double annulation 409', async () => {
    const { groupe, charge, daf } = await scenario();
    await energie.saisirReleve(groupe.id, niveau('400', 120), charge);
    const bas = await energie.saisirReleve(groupe.id, niveau('40', 60), charge);
    expect(bas.groupe.alerteActive).toBe(true);

    const annule = await energie.annulerReleve(groupe.id, bas.releve.id, { motif: 'Jauge mal lue' }, charge);
    expect(annule.releve).toMatchObject({ motifAnnulation: 'Jauge mal lue' });
    expect(annule.releve.annuleLe).not.toBeNull();
    expect(annule.groupe).toMatchObject({ niveauActuelLitres: '400.00', alerteActive: false });
    await expect(
      energie.annulerReleve(groupe.id, bas.releve.id, { motif: 'Encore' }, charge),
    ).rejects.toBeInstanceOf(ConflictException);
    await expect(
      energie.annulerReleve(groupe.id, '550e8400-e29b-41d4-a716-446655440000', { motif: 'x' }, charge),
    ).rejects.toBeInstanceOf(NotFoundException);

    const enVigueur = await energie.listerReleves(groupe.id, PAGE);
    expect(enVigueur.meta.total).toBe(1);
    const tous = await energie.listerReleves(groupe.id, { ...PAGE, inclureAnnules: 'true' });
    expect(tous.meta.total).toBe(2);
    expect(await alertes(groupe.id)).toHaveLength(1);
    expect(daf.id).toBeDefined();
  });

  it('refus : niveau au-delà de la capacité, niveau après livraison inférieur à la quantité, date future, groupe hors service', async () => {
    const { groupe, charge, admin } = await scenario();
    await expect(energie.saisirReleve(groupe.id, niveau('501', 10), charge)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    await expect(energie.saisirReleve(groupe.id, livraison('300', '200', 10), charge)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    await expect(energie.saisirReleve(groupe.id, niveau('100', -60), charge)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(
      energie.saisirReleve(groupe.id, { ...niveau('100', 10), montant: '5000' }, charge),
    ).rejects.toBeInstanceOf(BadRequestException);

    const horsService = await energie.modifierGroupe(groupe.id, { version: 1, actif: false }, admin);
    expect(horsService).toMatchObject({ actif: false, version: 2 });
    await expect(energie.saisirReleve(groupe.id, niveau('100', 10), charge)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    await expect(
      energie.saisirReleve('550e8400-e29b-41d4-a716-446655440000', niveau('100', 10), charge),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(await prisma.releveCarburant.count()).toBe(0);
  });

  it('modification : verrou optimiste ; seuil propre relevé → alerte déclenchée sans nouveau relevé', async () => {
    const { groupe, charge, daf, admin } = await scenario();
    await energie.saisirReleve(groupe.id, niveau('200', 10), charge);
    const modifie = await energie.modifierGroupe(groupe.id, { version: 1, seuilAlerteLitres: '250' }, admin);
    expect(modifie).toMatchObject({ seuilEffectifLitres: '250.00', alerteActive: true, version: 2 });
    // Auteur de la modification (ADMIN) hors des rôles d'alerte : chargé et DAF notifiés.
    expect((await alertes(groupe.id)).map((n) => n.destinataireId).sort()).toEqual(
      [charge.id, daf.id].sort(),
    );
    await expect(
      energie.modifierGroupe(groupe.id, { version: 1, libelle: 'x' }, admin),
    ).rejects.toBeInstanceOf(ConflictException);
    const remis = await energie.modifierGroupe(groupe.id, { version: 2, seuilAlerteLitres: null }, admin);
    expect(remis).toMatchObject({
      seuilAlerteLitres: null,
      seuilEffectifLitres: '125.00',
      alerteActive: false,
    });
  });

  it('seuil de la configuration : ENERGIE_SEUIL_ALERTE_POURCENT', async () => {
    energie = service({ ENERGIE_SEUIL_ALERTE_POURCENT: '50' });
    const { groupe, charge } = await scenario();
    const r = await energie.saisirReleve(groupe.id, niveau('240', 10), charge);
    expect(r.groupe).toMatchObject({ seuilEffectifLitres: '250.00', alerteActive: true });
  });

  it('relevés simultanés sous le seuil : une seule alerte', async () => {
    const { groupe, charge } = await scenario();
    await energie.saisirReleve(groupe.id, niveau('400', 60), charge);
    await Promise.all(
      Array.from({ length: 5 }, (_v, i) =>
        energie.saisirReleve(groupe.id, niveau(String(50 + i), 30 - i), charge),
      ),
    );
    expect(await alertes(groupe.id)).toHaveLength(1);
    expect((await energie.detailGroupe(groupe.id)).alerteActive).toBe(true);
  });

  it('liste des groupes : niveau courant de chaque groupe en une requête', async () => {
    const { groupe, charge, admin } = await scenario();
    const autre = await energie.creerGroupe(
      { code: 'GE-B', libelle: 'Groupe B', capaciteLitres: '200' },
      admin,
    );
    await energie.saisirReleve(groupe.id, niveau('400', 60), charge);
    await energie.saisirReleve(groupe.id, niveau('350', 30), charge);
    const liste = await energie.listerGroupes(PAGE);
    expect(liste.meta.total).toBe(2);
    const parId = new Map(liste.data.map((g) => [g.id, g]));
    expect(parId.get(groupe.id)?.niveauActuelLitres).toBe('350.00');
    expect(parId.get(autre.id)?.niveauActuelLitres).toBeNull();
    expect((await energie.listerGroupes({ ...PAGE, actif: 'false' })).meta.total).toBe(0);
  });

  it('bilan : consommation = premier niveau + livraisons suivantes − dernier niveau ; coupures du groupe', async () => {
    const { groupe, charge } = await scenario();
    await energie.saisirReleve(groupe.id, niveau('400', 600), charge);
    await energie.saisirReleve(groupe.id, niveau('150', 500), charge);
    await energie.saisirReleve(groupe.id, livraison('300', '450', 400), charge);
    await energie.saisirReleve(groupe.id, niveau('380', 300), charge);
    const annule = await energie.saisirReleve(groupe.id, niveau('10', 200), charge);
    await energie.annulerReleve(groupe.id, annule.releve.id, { motif: 'Erreur' }, charge);
    await energie.declarerCoupure(
      { debut: ilYa(450), fin: ilYa(390), groupeId: groupe.id, groupeDemarre: true },
      charge,
    );
    await energie.declarerCoupure({ debut: ilYa(100), groupeId: groupe.id, groupeDemarre: false }, charge);

    const bilan = await energie.bilan(groupe.id, { du: ilYa(700), au: ilYa(0) });
    expect(bilan).toMatchObject({
      nombreReleves: 4,
      niveauDebutLitres: '400.00',
      niveauFinLitres: '380.00',
      consommationLitres: '320.00',
      approvisionnements: { nombre: 1, litres: '300.00', montant: '2400000.00' },
      coupures: { nombre: 2, enCours: 1, dureeTotaleMinutes: 60, avecGroupeDemarre: 1 },
    });
    await expect(energie.bilan(groupe.id, { du: ilYa(0), au: ilYa(10) })).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });
});

describe('Intégration — saisies rejouées (clé d’idempotence)', () => {
  const erreurCle = /Clé d’idempotence déjà utilisée/;

  it('relevé : même envoi répété ou simultané → une ligne, un audit ; clé d’autrui ou d’un autre groupe : 409', async () => {
    const { groupe, charge, admin } = await scenario();
    const autre = await energie.creerGroupe(
      { code: uid('GF').toUpperCase().slice(0, 30), libelle: 'Groupe B', capaciteLitres: '500' },
      admin,
    );
    const dto = {
      type: TypeReleveCarburant.NIVEAU,
      releveLe: ilYa(5),
      niveauLitres: '300',
      cleIdempotence: randomUUID(),
    };
    const envois = await Promise.all([1, 2, 3].map(() => energie.saisirReleve(groupe.id, dto, charge)));
    const rejoue = await energie.saisirReleve(groupe.id, dto, charge);
    expect(new Set([...envois, rejoue].map((r) => r.releve.id)).size).toBe(1);
    expect(rejoue.groupe.niveauActuelLitres).toBe('300.00');
    expect(await prisma.releveCarburant.count()).toBe(1);
    expect(await prisma.auditLog.count({ where: { entity: 'ReleveCarburant' } })).toBe(1);
    await expect(energie.saisirReleve(groupe.id, dto, admin)).rejects.toThrow(erreurCle);
    await expect(energie.saisirReleve(autre.id, dto, charge)).rejects.toThrow(erreurCle);
    // Sans clé, deux saisies identiques restent deux saisies.
    await energie.saisirReleve(groupe.id, { ...dto, cleIdempotence: undefined }, charge);
    expect(await prisma.releveCarburant.count()).toBe(2);
  });

  it('coupure : même envoi répété ou simultané → une ligne ; clé d’autrui : 409', async () => {
    const { charge, admin } = await scenario();
    const dto = { debut: ilYa(60), groupeDemarre: false, cleIdempotence: randomUUID() };
    const envois = await Promise.all([1, 2, 3].map(() => energie.declarerCoupure(dto, charge)));
    const rejoue = await energie.declarerCoupure(dto, charge);
    expect(new Set([...envois, rejoue].map((c) => c.id)).size).toBe(1);
    expect(await prisma.coupureCourant.count()).toBe(1);
    expect(await prisma.auditLog.count({ where: { entity: 'CoupureCourant' } })).toBe(1);
    await expect(energie.declarerCoupure(dto, admin)).rejects.toThrow(erreurCle);
  });
});

describe('Intégration — journal des coupures (MB-02)', () => {
  it('coupure en cours puis close (groupe démarré entre-temps), durée, audit', async () => {
    const { groupe, charge } = await scenario();
    const enCours = await energie.declarerCoupure({ debut: ilYa(90), groupeDemarre: false }, charge);
    expect(enCours).toMatchObject({ fin: null, dureeMinutes: null, groupe: null, version: 1 });
    expect((await energie.listerCoupures({ ...PAGE, enCours: 'true' })).meta.total).toBe(1);

    const close = await energie.terminerCoupure(
      enCours.id,
      { version: 1, fin: ilYa(0), groupeId: groupe.id, groupeDemarre: true },
      charge,
    );
    expect(close).toMatchObject({ dureeMinutes: 90, groupeDemarre: true, version: 2 });
    expect(close.groupe?.id).toBe(groupe.id);
    await expect(
      energie.terminerCoupure(enCours.id, { version: 2, fin: ilYa(0) }, charge),
    ).rejects.toBeInstanceOf(ConflictException);
    expect((await energie.listerCoupures({ ...PAGE, enCours: 'true' })).meta.total).toBe(0);
    expect(await prisma.auditLog.count({ where: { entity: 'CoupureCourant', entityId: enCours.id } })).toBe(
      2,
    );
  });

  it('refus : fin avant le début, groupe démarré sans groupe, date future, version périmée', async () => {
    const { charge } = await scenario();
    await expect(
      energie.declarerCoupure({ debut: ilYa(10), fin: ilYa(20), groupeDemarre: false }, charge),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      energie.declarerCoupure({ debut: ilYa(10), groupeDemarre: true }, charge),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      energie.declarerCoupure({ debut: ilYa(-60), groupeDemarre: false }, charge),
    ).rejects.toBeInstanceOf(BadRequestException);
    const c = await energie.declarerCoupure({ debut: ilYa(30), groupeDemarre: false }, charge);
    await expect(energie.terminerCoupure(c.id, { version: 1, fin: ilYa(40) }, charge)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    await expect(energie.terminerCoupure(c.id, { version: 3, fin: ilYa(0) }, charge)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('annulation motivée : exclue des listes par défaut, plus de fin possible', async () => {
    const { charge } = await scenario();
    const c = await energie.declarerCoupure({ debut: ilYa(30), groupeDemarre: false }, charge);
    const annulee = await energie.annulerCoupure(c.id, { version: 1, motif: 'Doublon' }, charge);
    expect(annulee).toMatchObject({ motifAnnulation: 'Doublon', version: 2 });
    expect((await energie.listerCoupures(PAGE)).meta.total).toBe(0);
    expect((await energie.listerCoupures({ ...PAGE, inclureAnnulees: 'true' })).meta.total).toBe(1);
    await expect(energie.terminerCoupure(c.id, { version: 2, fin: ilYa(0) }, charge)).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(energie.annulerCoupure(c.id, { version: 2, motif: 'x' }, charge)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });
});

describe('Intégration — contraintes CHECK (MB-02)', () => {
  it('la base refuse les états incohérents', async () => {
    const { groupe, charge } = await scenario();
    const { releve } = await energie.saisirReleve(groupe.id, niveau('100', 10), charge);
    const c = await energie.declarerCoupure({ debut: ilYa(30), groupeDemarre: false }, charge);

    // Relevé de niveau avec une quantité, livraison sans quantité, niveau négatif.
    await expect(
      prisma.releveCarburant.update({ where: { id: releve.id }, data: { quantiteLitres: '5' } }),
    ).rejects.toThrow();
    await expect(
      prisma.releveCarburant.update({
        where: { id: releve.id },
        data: { type: TypeReleveCarburant.APPROVISIONNEMENT },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.releveCarburant.update({ where: { id: releve.id }, data: { niveauLitres: '-1' } }),
    ).rejects.toThrow();
    // Annulation partielle.
    await expect(
      prisma.releveCarburant.update({ where: { id: releve.id }, data: { annuleLe: new Date() } }),
    ).rejects.toThrow();
    // Coupure : fin avant le début, groupe démarré sans groupe, annulation partielle.
    await expect(
      prisma.coupureCourant.update({ where: { id: c.id }, data: { fin: new Date(Date.now() - 3_600_000) } }),
    ).rejects.toThrow();
    await expect(
      prisma.coupureCourant.update({ where: { id: c.id }, data: { groupeDemarre: true } }),
    ).rejects.toThrow();
    await expect(
      prisma.coupureCourant.update({ where: { id: c.id }, data: { motifAnnulation: 'x' } }),
    ).rejects.toThrow();
    // Groupe : seuil au-delà de la capacité, capacité nulle.
    await expect(
      prisma.groupeElectrogene.update({ where: { id: groupe.id }, data: { seuilAlerteLitres: '600' } }),
    ).rejects.toThrow();
    await expect(
      prisma.groupeElectrogene.update({ where: { id: groupe.id }, data: { capaciteLitres: '0' } }),
    ).rejects.toThrow();
  });
});
