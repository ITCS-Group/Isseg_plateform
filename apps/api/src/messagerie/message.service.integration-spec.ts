import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../test/prisma-test-client';
import { AuditService } from '../common/audit/audit.service';
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { CopiesEmailService } from '../notifications/copies-email/copies-email.service';
import { NotificationsService } from '../notifications/notifications.service';
import { OutboxService } from '../outbox/outbox.service';
import { StorageService } from '../storage/storage.service';
import { MessageService } from './message.service';

let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;

let prisma: PrismaClient;

const creerStockage = () =>
  new StorageService(prisma as never, new AuditService(), new Map() as never, {} as never);

const creerService = (destinatairesParHeure = 200, storage = creerStockage(), copies?: CopiesEmailService) => {
  const audit = new AuditService();
  const service = new MessageService(
    prisma as never,
    audit,
    new NotificationsService(prisma as never, audit, copies),
    { destinatairesMax: 50, destinatairesParHeure, contenuMax: 5_000, piecesMax: 5 },
    storage,
  );
  service.onModuleInit();
  return service;
};

const deposer = (deposeParId: string, rattachement: { entity?: string; entityId?: string } = {}) =>
  prisma.fichierStocke.create({
    data: {
      cle: uid('cle'),
      pilote: 'local',
      nomOriginal: 'note.pdf',
      typeMime: 'application/pdf',
      taille: 12,
      sha256: 'a'.repeat(64),
      deposeParId,
      ...rattachement,
    },
  });

const enTantQue = (id: string, roles: string[] = []) => ({ id, roles }) as AuthenticatedUser;

const makePersonnel = async (nom: string, prenom: string, actif = true) => {
  const compte = await makeUtilisateur(nom, prenom);
  await prisma.personnel.create({
    data: { userId: compte.id, matricule: uid('P'), poste: 'Secrétaire', dateEmbauche: new Date(), actif },
  });
  return compte;
};

async function makeUtilisateur(nom = 'Bah', prenom = 'Mamadou') {
  return prisma.utilisateur.create({
    data: { nom, prenom, email: uid('u') + '@t.local', motDePasseHash: 'x' },
  });
}

beforeAll(() => {
  prisma = createTestPrisma();
});

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await truncateAll(prisma);
});

describe('Intégration — MessageService (isseg_test)', () => {
  it('copie par e-mail activée : une demande d’envoi par destinataire actif, sans le texte du message', async () => {
    const copies = new CopiesEmailService(new OutboxService(), {
      getOrThrow: () => ({ categories: new Set(['SYSTEME']), urlPortail: 'https://portail.example' }),
    } as never);
    const service = creerService(undefined, undefined, copies);
    const [expediteur, d1, d2] = [await makeUtilisateur(), await makeUtilisateur(), await makeUtilisateur()];

    await service.create({ destinataireIds: [d1.id, d2.id], contenu: 'Texte confidentiel' }, expediteur.id);

    const envois = await prisma.outboxEvent.findMany({ where: { eventType: 'EmailNotificationRequested' } });
    const contenus = envois.map((e) => e.payload as { destinataires: string[]; texte: string });
    expect(contenus.map((c) => c.destinataires).sort()).toEqual([[d1.email], [d2.email]].sort());
    expect(JSON.stringify(contenus)).not.toContain('Texte confidentiel');
  });

  it('create : message à deux destinataires, visible dans leurs boîtes de réception', async () => {
    const service = creerService();
    const expediteur = await makeUtilisateur('Bah', 'Mamadou');
    const destA = await makeUtilisateur('Diallo', 'Fatou');
    const destB = await makeUtilisateur('Camara', 'Ibrahim');

    const message = await service.create(
      { destinataireIds: [destA.id, destB.id], contenu: 'Réunion demain 10h' },
      expediteur.id,
    );
    expect(message.destinataires).toHaveLength(2);

    const recusA = await service.findRecus({ page: 1, limit: 20 }, destA.id);
    expect(recusA.data).toHaveLength(1);
    expect(recusA.data[0].contenu).toBe('Réunion demain 10h');

    const envoyes = await service.findEnvoyes({ page: 1, limit: 20 }, expediteur.id);
    expect(envoyes.data).toHaveLength(1);

    const notifications = await prisma.notification.findMany();
    expect(notifications.map((n) => n.destinataireId).sort()).toEqual([destA.id, destB.id].sort());
    expect(notifications[0]).toMatchObject({ lien: `/messages/${message.id}`, message: 'Mamadou Bah vous a écrit.' });
  });

  it('create : destinataire introuvable → NotFoundException, rien en base', async () => {
    const service = creerService();
    const expediteur = await makeUtilisateur();

    await expect(
      service.create({ destinataireIds: ['00000000-0000-0000-0000-000000000000'], contenu: 'x' }, expediteur.id),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(await prisma.messageInterne.count()).toBe(0);
  });

  it('chercherDestinataires : personnel en activité seulement, mots dans n’importe quel ordre', async () => {
    const service = creerService();
    const moi = await makePersonnel('Bah', 'Mamadou');
    const autre = await makePersonnel('Bah', 'Mamadou Alpha');
    await makePersonnel('Bah', 'Mamadou Parti', false);
    const desactive = await makePersonnel('Bah', 'Mamadou Désactivé');
    await prisma.utilisateur.update({ where: { id: desactive.id }, data: { estActif: false } });
    const etudiant = await makeUtilisateur('Bah', 'Mamadou Étudiant');
    const chercher = (q: string, id: string) => service.chercherDestinataires({ q, page: 1, limit: 20 }, id);

    const trouves = await chercher('mamadou BAH', moi.id);
    expect(trouves.data).toEqual([
      { id: autre.id, nom: 'Bah', prenom: 'Mamadou Alpha', poste: 'Secrétaire', departement: null },
    ]);
    expect(trouves.meta.total).toBe(1);
    expect((await chercher('mamadou camara', moi.id)).data).toEqual([]);
    await expect(chercher('bah', etudiant.id)).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('chercherDestinataires : par poste ou par département, combinés au nom', async () => {
    const service = creerService();
    const moi = await makePersonnel('Sylla', 'Awa');
    const [bah, camara, parti] = await Promise.all([
      makePersonnel('Bah', 'Moussa'),
      makePersonnel('Camara', 'Ibrahima'),
      makePersonnel('Diallo', 'Fatou', false),
    ]);
    const departement = await prisma.departement.create({
      data: { code: uid('D'), nom: 'Sciences humaines', description: 'Test' },
    });
    await prisma.personnel.updateMany({
      where: { userId: { in: [bah.id, parti.id] } },
      data: { departementId: departement.id },
    });
    await prisma.personnel.update({ where: { userId: camara.id }, data: { poste: 'Agent comptable' } });
    const chercher = async (q: string) =>
      (await service.chercherDestinataires({ q, page: 1, limit: 20 }, moi.id)).data;

    expect((await chercher('COMPTABLE')).map((p) => p.id)).toEqual([camara.id]);
    // Une fiche inactive reste introuvable, quel que soit le critère.
    expect(await chercher('humaines')).toEqual([
      { id: bah.id, nom: 'Bah', prenom: 'Moussa', poste: 'Secrétaire', departement: 'Sciences humaines' },
    ]);
    // Avec ou sans accents, dans la recherche comme dans les fiches.
    for (const q of ['bah sciences secrétaire', 'BAH secretaire', 'SECRÉTAIRE bah', 'bàh']) {
      expect((await chercher(q)).map((p) => p.id)).toEqual([bah.id]);
    }
    // « % » et « _ » sont cherchés tels quels.
    expect(await chercher('b%h')).toEqual([]);
    expect(await chercher('__')).toEqual([]);
    expect(await chercher('bah comptable')).toEqual([]);
  });

  it('findOne : un tiers ne peut pas lire un message qui ne le concerne pas', async () => {
    const service = creerService();
    const expediteur = await makeUtilisateur();
    const destinataire = await makeUtilisateur();
    const tiers = await makeUtilisateur();

    const message = await service.create({ destinataireIds: [destinataire.id], contenu: 'Confidentiel' }, expediteur.id);

    await expect(service.findOne(message.id, tiers.id)).rejects.toBeInstanceOf(ForbiddenException);
    await expect(service.findOne(message.id, destinataire.id)).resolves.toMatchObject({ id: message.id });
  });

  it('fil : chacun ne voit que les messages envoyés ou reçus par lui', async () => {
    const service = creerService();
    const [awa, bah, camara, tiers] = await Promise.all([
      makeUtilisateur('Sylla', 'Awa'),
      makeUtilisateur('Bah', 'Moussa'),
      makeUtilisateur('Camara', 'Ibrahima'),
      makeUtilisateur(),
    ]);
    const PAGE = { page: 1, limit: 20 };
    const m1 = await service.create({ destinataireIds: [bah.id], contenu: 'Question' }, awa.id);
    const m2 = await service.create({ destinataireIds: [awa.id], contenu: 'Réponse', reponseAId: m1.id }, bah.id);
    // Camara n'est ajouté qu'à la troisième étape.
    const m3 = await service.create(
      { destinataireIds: [bah.id, camara.id], contenu: 'Suite', reponseAId: m2.id },
      awa.id,
    );
    await service.create({ destinataireIds: [bah.id], contenu: 'Autre sujet' }, awa.id);

    const fil = await service.findFil(m2.id, PAGE, awa.id);
    expect(fil.data.map((m) => [m.contenu, m.reponseAId])).toEqual([
      ['Suite', m2.id],
      ['Réponse', m1.id],
      ['Question', null],
    ]);
    expect(fil.meta.total).toBe(3);
    expect((await service.findFil(m1.id, { page: 2, limit: 2 }, bah.id)).data.map((m) => m.contenu)).toEqual(['Question']);
    expect((await service.findFil(m3.id, PAGE, camara.id)).data.map((m) => m.contenu)).toEqual(['Suite']);

    await expect(service.findFil(m1.id, PAGE, camara.id)).rejects.toBeInstanceOf(ForbiddenException);
    const nombre = await prisma.messageInterne.count();
    await expect(
      service.create({ destinataireIds: [awa.id], contenu: 'x', reponseAId: m1.id }, tiers.id),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(await prisma.messageInterne.count()).toBe(nombre);
  });

  it('lecture : datée une fois, connue de l’expéditeur, notification lue ; les autres messages ignorés', async () => {
    const service = creerService();
    const [awa, bah, camara] = await Promise.all([makeUtilisateur(), makeUtilisateur(), makeUtilisateur()]);
    const PAGE = { page: 1, limit: 20 };
    const m = await service.create({ destinataireIds: [bah.id, camara.id], contenu: 'Note' }, awa.id);
    const autre = await service.create({ destinataireIds: [camara.id], contenu: 'Autre' }, awa.id);
    expect(await service.compterNonLus(bah.id)).toEqual({ count: 1 });
    expect((await service.findRecus(PAGE, bah.id)).data[0].luLe).toBeNull();

    // Deux onglets à la fois : une seule lecture. Un message non reçu est ignoré.
    const lectures = await Promise.all([
      service.marquerLus([m.id, autre.id], bah.id),
      service.marquerLus([m.id, autre.id], bah.id),
    ]);
    expect(lectures.map((l) => l.count).sort()).toEqual([0, 1]);
    expect(await service.marquerLus([m.id], awa.id)).toEqual({ count: 0 });
    expect(await prisma.lectureMessage.findMany()).toMatchObject([{ messageId: m.id, utilisateurId: bah.id }]);
    expect(await prisma.auditLog.count({ where: { entity: 'MessageInterne', action: 'UPDATE' } })).toBe(1);
    expect(await prisma.notification.count({ where: { destinataireId: bah.id, lueLe: null } })).toBe(0);
    expect(await prisma.notification.count({ where: { destinataireId: camara.id, lueLe: null } })).toBe(2);

    expect(await service.compterNonLus(bah.id)).toEqual({ count: 0 });
    expect((await service.findRecus(PAGE, bah.id)).data[0]).toMatchObject({ luLe: expect.any(Date), nombreLectures: null });
    expect((await service.findEnvoyes(PAGE, awa.id)).data.map((x) => x.nombreLectures)).toEqual([0, 1]);
    expect((await service.findOne(m.id, awa.id)).lectures.map((l) => l.utilisateurId)).toEqual([bah.id]);
    expect((await service.findOne(m.id, camara.id)).lectures).toEqual([]);
  });

  it('pièce jointe : lue par l’expéditeur et le destinataire, par personne d’autre', async () => {
    const storage = creerStockage();
    const service = creerService(200, storage);
    const [expediteur, destinataire, tiers] = await Promise.all([
      makeUtilisateur(),
      makeUtilisateur(),
      makeUtilisateur(),
    ]);
    const fichier = await deposer(expediteur.id);
    await expect(storage.trouver(fichier.id, enTantQue(destinataire.id))).rejects.toBeInstanceOf(NotFoundException);

    const message = await service.create(
      { destinataireIds: [destinataire.id], contenu: 'Voir la note', fichierIds: [fichier.id] },
      expediteur.id,
    );
    expect(message.nombrePieces).toBe(1);
    expect((await service.findRecus({ page: 1, limit: 20 }, destinataire.id)).data[0].nombrePieces).toBe(1);
    expect((await service.findOne(message.id, destinataire.id)).pieces).toEqual([
      { fichierId: fichier.id, nomOriginal: 'note.pdf', typeMime: 'application/pdf', taille: 12 },
    ]);
    for (const { id } of [expediteur, destinataire]) {
      await expect(storage.trouver(fichier.id, enTantQue(id))).resolves.toMatchObject({ entityId: message.id });
    }
    await expect(storage.trouver(fichier.id, enTantQue(tiers.id, ['ADMIN']))).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('pièce d’autrui, d’un autre dossier ou déjà jointe : refusée, fichier inchangé', async () => {
    const service = creerService();
    const [expediteur, destinataire] = await Promise.all([makeUtilisateur(), makeUtilisateur()]);
    const libre = await deposer(expediteur.id);
    const dAutrui = await deposer(destinataire.id);
    const autreDossier = await deposer(expediteur.id, { entity: 'DossierInscription', entityId: 'd-1' });
    const envoyer = (...fichierIds: string[]) =>
      service.create({ destinataireIds: [destinataire.id], contenu: 'x', fichierIds }, expediteur.id);

    await expect(envoyer(libre.id, dAutrui.id)).rejects.toBeInstanceOf(NotFoundException);
    await expect(envoyer(libre.id, autreDossier.id)).rejects.toBeInstanceOf(NotFoundException);
    expect(await prisma.messageInterne.count()).toBe(0);
    expect((await prisma.fichierStocke.findUniqueOrThrow({ where: { id: libre.id } })).entity).toBeNull();

    // Deux envois simultanés du même fichier : un seul message part.
    const issues = await Promise.allSettled([envoyer(libre.id), envoyer(libre.id)]);
    expect(issues.map((i) => i.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(await prisma.pieceMessage.count()).toBe(1);
  });

  it('fichier déposé en se disant rattaché au message d’autrui : ni pièce, ni accès', async () => {
    const storage = creerStockage();
    const service = creerService(200, storage);
    const [expediteur, destinataire, intrus] = await Promise.all([
      makeUtilisateur(),
      makeUtilisateur(),
      makeUtilisateur(),
    ]);
    const message = await service.create({ destinataireIds: [destinataire.id], contenu: 'x' }, expediteur.id);
    const faux = await deposer(intrus.id, { entity: 'MessageInterne', entityId: message.id });

    expect((await service.findOne(message.id, destinataire.id)).pieces).toEqual([]);
    await expect(storage.trouver(faux.id, enTantQue(destinataire.id))).rejects.toBeInstanceOf(NotFoundException);
  });

  it('create : compte désactivé refusé, ni message ni audit', async () => {
    const expediteur = await makeUtilisateur();
    const inactif = await makeUtilisateur();
    await prisma.utilisateur.update({ where: { id: inactif.id }, data: { estActif: false } });

    await expect(
      creerService().create({ destinataireIds: [inactif.id], contenu: 'x' }, expediteur.id),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(await prisma.messageInterne.count()).toBe(0);
    expect(await prisma.auditLog.count()).toBe(0);
  });

  it('create : des envois simultanés ne contournent pas le quota horaire', async () => {
    const service = creerService(5);
    const expediteur = await makeUtilisateur();
    const autre = await makeUtilisateur();
    const cibles = await Promise.all([makeUtilisateur(), makeUtilisateur()]);
    const envoi = { destinataireIds: cibles.map((c) => c.id), contenu: 'x' };

    const issues = await Promise.allSettled(Array.from({ length: 5 }, () => service.create(envoi, expediteur.id)));
    expect(issues.filter((i) => i.status === 'fulfilled')).toHaveLength(2);
    expect(await prisma.messageInterne.count()).toBe(2);
    expect(await prisma.auditLog.count({ where: { entity: 'MessageInterne', action: 'CREATE' } })).toBe(2);

    // Le quota est propre à l'expéditeur, sur une heure glissante.
    await expect(service.create(envoi, autre.id)).resolves.toBeDefined();
    await prisma.messageInterne.updateMany({ data: { createdAt: new Date(Date.now() - 3_700_000) } });
    await expect(service.create(envoi, expediteur.id)).resolves.toBeDefined();
  });
});
