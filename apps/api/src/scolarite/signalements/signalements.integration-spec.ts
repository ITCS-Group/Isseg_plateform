import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../../test/prisma-test-client';
import { AuditService } from '../../common/audit/audit.service';
import { NotificationsService } from '../../notifications/notifications.service';
import { lireConfigSignalements } from './signalements.config';
import { SignalementsService } from './signalements.service';

/**
 * Signalements d'état civil et de bourse (S-09) sur une vraie base : dépôt
 * par l'étudiant et par la Scolarité, transmission, clôture, plafond sous
 * concurrence, notifications, audit, état civil jamais modifié, contraintes
 * en base.
 */

let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;
const PAGE = { page: 1, limit: 20 };

let prisma: PrismaClient;
let audit: AuditService;
let notifications: NotificationsService;
let signalements: SignalementsService;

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

async function etudiant(nom = 'Camara') {
  const user = await compte(['ETUDIANT'], nom);
  const matricule = uid('ISSEG');
  const fiche = await prisma.etudiant.create({
    data: { userId: user.id, matriculeUnique: matricule, dateNaissance: new Date(Date.UTC(2003, 1, 1)) },
  });
  return { user, fiche, matricule };
}

function service(env: Record<string, string> = {}) {
  return new SignalementsService(prisma as never, audit, notifications, lireConfigSignalements(env));
}

const ETAT_CIVIL = {
  type: 'ETAT_CIVIL' as const,
  champ: 'DATE_NAISSANCE',
  valeurConstatee: '2003-02-01',
  valeurAttendue: '2003-01-02',
  description: 'Jour et mois inversés sur le relevé de L1',
};
const BOURSE = { type: 'BOURSE' as const, description: 'Bourse non versée depuis octobre' };

beforeAll(() => {
  prisma = createTestPrisma();
  audit = new AuditService();
  notifications = new NotificationsService(prisma as never, audit);
});

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await truncateAll(prisma);
  signalements = service();
});

describe('Signalements — dépôt (S-09)', () => {
  it('étudiant : état civil enregistré, Scolarité notifiée, audit sans valeurs', async () => {
    const scol = await compte(['SCOLARITE']);
    const inactif = await compte(['SCOLARITE']);
    await prisma.utilisateur.update({ where: { id: inactif.id }, data: { estActif: false } });
    const e = await etudiant();
    const s = await signalements.creerPourMoi({ ...ETAT_CIVIL }, e.user);
    expect(s).toMatchObject({
      statut: 'OUVERT',
      type: 'ETAT_CIVIL',
      champ: 'DATE_NAISSANCE',
      valeurConstatee: '2003-02-01',
      valeurAttendue: '2003-01-02',
      parEtudiant: true,
      signaleParId: e.user.id,
      etudiant: { id: e.fiche.id, matricule: e.matricule, nom: 'Camara' },
      version: 1,
    });
    const notifs = await prisma.notification.findMany({ where: { entityId: s.id } });
    expect(notifs.map((n) => n.destinataireId)).toEqual([scol.id]);
    expect(notifs[0].message).not.toMatch(/2003|inversés/);
    const journal = await prisma.auditLog.findMany({
      where: { entity: 'SignalementScolarite', entityId: s.id },
    });
    expect(journal).toHaveLength(1);
    expect(JSON.stringify(journal[0].details)).not.toMatch(/2003|inversés/);
  });

  it('Scolarité : bourse par matricule, étudiant notifié ; contenu incohérent (400), matricule inconnu (404)', async () => {
    const scol = await compte(['SCOLARITE']);
    const e = await etudiant();
    const s = await signalements.creer({ ...BOURSE, matricule: e.matricule }, scol);
    expect(s).toMatchObject({ type: 'BOURSE', champ: null, valeurConstatee: null, parEtudiant: false });
    const notif = await prisma.notification.findFirstOrThrow({ where: { entityId: s.id } });
    expect(notif).toMatchObject({ destinataireId: e.user.id, lien: `/etudiant/signalements/${s.id}` });
    await expect(
      signalements.creer({ ...BOURSE, champ: 'NOM', matricule: e.matricule }, scol),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      signalements.creer({ ...ETAT_CIVIL, champ: 'RELIGION', matricule: e.matricule }, scol),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(signalements.creer({ ...BOURSE, matricule: 'INCONNU' }, scol)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(await prisma.signalementScolarite.count()).toBe(1);
  });

  it('plafond de signalements en cours déposés par l’étudiant, même sous concurrence', async () => {
    const e = await etudiant();
    const s = service({ SIGNALEMENT_MAX_OUVERTS_ETUDIANT: '2' });
    const resultats = await Promise.allSettled(
      Array.from({ length: 4 }, () => s.creerPourMoi({ ...BOURSE }, e.user)),
    );
    expect(resultats.filter((r) => r.status === 'fulfilled')).toHaveLength(2);
    for (const r of resultats.filter((r) => r.status === 'rejected')) {
      expect((r as PromiseRejectedResult).reason).toBeInstanceOf(UnprocessableEntityException);
    }
    // Un signalement clos libère une place ; ceux de la Scolarité ne comptent pas.
    const scol = await compte(['SCOLARITE']);
    await s.creer({ ...BOURSE, matricule: e.matricule }, scol);
    const premier = await prisma.signalementScolarite.findFirstOrThrow({
      where: { signaleParId: e.user.id },
    });
    await s.clore(premier.id, { version: premier.version, motif: 'Doublon' }, scol);
    await expect(s.creerPourMoi({ ...BOURSE }, e.user)).resolves.toMatchObject({ statut: 'OUVERT' });
  });
});

describe('Signalements — instruction (S-09)', () => {
  it('état civil : transmis au service des examens puis clos ; état civil de l’étudiant inchangé', async () => {
    const scol = await compte(['SCOLARITE']);
    const e = await etudiant();
    const s = await signalements.creerPourMoi({ ...ETAT_CIVIL }, e.user);

    const transmis = await signalements.transmettre(
      s.id,
      { version: s.version, commentaire: 'Bordereau n° 12' },
      scol,
    );
    expect(transmis).toMatchObject({
      statut: 'TRANSMIS',
      transmisA: 'Service des examens',
      transmisParId: scol.id,
      commentaireTransmission: 'Bordereau n° 12',
      version: 2,
    });
    expect(transmis.transmisLe).toBeInstanceOf(Date);
    await expect(signalements.transmettre(s.id, { version: 2 }, scol)).rejects.toBeInstanceOf(
      ConflictException,
    );
    await expect(
      signalements.clore(s.id, { version: 1, motif: 'Relevé corrigé' }, scol),
    ).rejects.toBeInstanceOf(ConflictException);

    const clos = await signalements.clore(s.id, { version: 2, motif: 'Relevé corrigé' }, scol);
    expect(clos).toMatchObject({
      statut: 'CLOS',
      motifCloture: 'Relevé corrigé',
      closParId: scol.id,
      version: 3,
    });
    await expect(signalements.clore(s.id, { version: 3, motif: 'x' }, scol)).rejects.toBeInstanceOf(
      ConflictException,
    );

    const notifsEtudiant = await prisma.notification.findMany({
      where: { entityId: s.id, destinataireId: e.user.id },
    });
    expect(notifsEtudiant.map((n) => n.titre).sort()).toEqual([
      'Signalement d’état civil clos',
      'Signalement d’état civil transmis',
    ]);
    const journal = await prisma.auditLog.findMany({
      where: { entity: 'SignalementScolarite', entityId: s.id },
    });
    expect(journal.map((j) => j.action).sort()).toEqual(['CREATE', 'UPDATE', 'UPDATE']);
    expect(journal.map((j) => (j.details as { operation?: string }).operation)).toEqual(
      expect.arrayContaining(['transmission', 'cloture']),
    );
    const fiche = await prisma.etudiant.findUniqueOrThrow({ where: { id: e.fiche.id } });
    expect(fiche.dateNaissance.toISOString()).toBe(e.fiche.dateNaissance.toISOString());
  });

  it('bourse : destinataire obligatoire sans défaut configuré, accepté s’il est saisi ou configuré', async () => {
    const scol = await compte(['SCOLARITE']);
    const e = await etudiant();
    const s = await signalements.creerPourMoi({ ...BOURSE }, e.user);
    await expect(signalements.transmettre(s.id, { version: 1 }, scol)).rejects.toBeInstanceOf(
      UnprocessableEntityException,
    );
    const t = await signalements.transmettre(s.id, { version: 1, destinataire: 'Service des bourses' }, scol);
    expect(t.transmisA).toBe('Service des bourses');

    const configure = service({ SIGNALEMENT_BOURSE_DESTINATAIRE: 'DAF' });
    const s2 = await configure.creerPourMoi({ ...BOURSE }, e.user);
    await expect(configure.transmettre(s2.id, { version: 1 }, scol)).resolves.toMatchObject({
      transmisA: 'DAF',
    });
  });

  it('clôture directe d’un signalement ouvert par un agent : l’agent et l’étudiant sont notifiés', async () => {
    const agent = await compte(['SCOLARITE']);
    const autre = await compte(['SCOLARITE']);
    const e = await etudiant();
    const s = await signalements.creer({ ...ETAT_CIVIL, matricule: e.matricule }, agent);
    await signalements.clore(s.id, { version: 1, motif: 'Non fondé' }, autre);
    const destinataires = await prisma.notification.findMany({
      where: { entityId: s.id, titre: 'Signalement d’état civil clos' },
      select: { destinataireId: true },
    });
    expect(destinataires.map((d) => d.destinataireId).sort()).toEqual([agent.id, e.user.id].sort());
  });
});

describe('Signalements — lecture (S-09)', () => {
  it('liste filtrée et paginée ; mes signalements ; détail refusé à un autre étudiant', async () => {
    const scol = await compte(['SCOLARITE']);
    const a = await etudiant('Camara');
    const b = await etudiant('Diallo');
    const sa = await signalements.creerPourMoi({ ...ETAT_CIVIL }, a.user);
    await signalements.creer({ ...BOURSE, matricule: a.matricule }, scol);
    await signalements.creerPourMoi({ ...BOURSE }, b.user);

    expect((await signalements.lister({ ...PAGE })).meta.total).toBe(3);
    expect((await signalements.lister({ ...PAGE, type: 'BOURSE' })).meta.total).toBe(2);
    const parNom = await signalements.lister({ ...PAGE, q: 'diall' });
    expect(parNom.data.map((d) => d.etudiant.nom)).toEqual(['Diallo']);
    expect(parNom.data[0]).not.toHaveProperty('description');

    const miens = await signalements.miens({ ...PAGE }, a.user);
    expect(miens.meta.total).toBe(2);
    expect((await signalements.miens({ ...PAGE, type: 'ETAT_CIVIL' }, a.user)).data.map((d) => d.id)).toEqual(
      [sa.id],
    );

    await expect(signalements.detail(sa.id, a.user)).resolves.toMatchObject({ id: sa.id });
    await expect(signalements.detail(sa.id, b.user)).rejects.toBeInstanceOf(NotFoundException);
    const admin = await compte(['ADMIN']);
    await expect(signalements.detail(sa.id, admin)).resolves.toMatchObject({ id: sa.id });
  });
});

describe('Signalements — contraintes en base (S-09)', () => {
  it('type, transmission, clôture et version cohérents', async () => {
    const e = await etudiant();
    const base = { etudiantId: e.fiche.id, signaleParId: e.user.id, description: 'x' };
    await expect(
      prisma.signalementScolarite.create({ data: { ...base, type: 'BOURSE', champ: 'NOM' } }),
    ).rejects.toThrow(/SignalementScolarite_type_check/);
    await expect(
      prisma.signalementScolarite.create({ data: { ...base, type: 'ETAT_CIVIL', champ: 'NOM' } }),
    ).rejects.toThrow(/SignalementScolarite_type_check/);
    await expect(
      prisma.signalementScolarite.create({
        data: {
          ...base,
          type: 'BOURSE',
          statut: 'TRANSMIS',
          transmisLe: new Date(),
          transmisParId: e.user.id,
        },
      }),
    ).rejects.toThrow(/SignalementScolarite_transmission_check/);
    await expect(
      prisma.signalementScolarite.create({
        data: { ...base, type: 'BOURSE', commentaireTransmission: 'x' },
      }),
    ).rejects.toThrow(/SignalementScolarite_transmission_check/);
    await expect(
      prisma.signalementScolarite.create({
        data: { ...base, type: 'BOURSE', statut: 'CLOS', closLe: new Date(), closParId: e.user.id },
      }),
    ).rejects.toThrow(/SignalementScolarite_cloture_check/);
    await expect(
      prisma.signalementScolarite.create({ data: { ...base, type: 'BOURSE', version: 0 } }),
    ).rejects.toThrow(/SignalementScolarite_version_check/);
    expect(await prisma.signalementScolarite.count()).toBe(0);
  });
});
