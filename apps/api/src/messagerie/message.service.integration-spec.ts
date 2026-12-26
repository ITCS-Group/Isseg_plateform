import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../test/prisma-test-client';
import { AuditService } from '../common/audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { MessageService } from './message.service';

let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;

let prisma: PrismaClient;

const creerService = (destinatairesParHeure = 200) => {
  const audit = new AuditService();
  return new MessageService(prisma as never, audit, new NotificationsService(prisma as never, audit), {
    destinatairesMax: 50,
    destinatairesParHeure,
    contenuMax: 5_000,
  });
};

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
    expect(trouves.data).toEqual([{ id: autre.id, nom: 'Bah', prenom: 'Mamadou Alpha', poste: 'Secrétaire' }]);
    expect(trouves.meta.total).toBe(1);
    expect((await chercher('mamadou camara', moi.id)).data).toEqual([]);
    await expect(chercher('bah', etudiant.id)).rejects.toBeInstanceOf(ForbiddenException);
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
