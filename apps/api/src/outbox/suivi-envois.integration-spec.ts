import { OutboxEventStatus, PrismaClient } from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../test/prisma-test-client';
import { OutboxAdminService } from './outbox-admin.service';
import { OutboxRelaisService } from './outbox-relais.service';
import { registreOutboxParDefaut } from './outbox.evenements';
import type { AvancementJob, EchecTraitement, PublicateurFiles } from './publicateur-files';
import { SuiviEnvoisService } from './suivi-envois.service';

/** File en mémoire : comme BullMQ, elle ignore un ajout dont l'identifiant est encore connu. */
class FileEnMemoire implements PublicateurFiles {
  readonly jobs = new Map<string, AvancementJob>();
  async publier(_file: string, _nom: string, _donnees: unknown, { jobId }: { jobId: string }) {
    if (!this.jobs.has(jobId)) this.jobs.set(jobId, 'EN_COURS');
  }
  async echecs(file: string): Promise<EchecTraitement[]> {
    if (file !== 'moodle-sync') return [];
    return [...this.jobs].filter(([, e]) => e === 'ECHEC').map(([id]) => ({ id, motif: 'moodle_indisponible' }));
  }
  async retirer(_file: string, jobId: string) {
    this.jobs.delete(jobId);
  }
  async avancement(_file: string, jobId: string) {
    return this.jobs.get(jobId) ?? 'INTROUVABLE';
  }
  async fermer() {}
}

let prisma: PrismaClient;
let file: FileEnMemoire;
let relais: OutboxRelaisService;
let suivi: SuiviEnvoisService;

beforeAll(() => {
  prisma = createTestPrisma();
});
beforeEach(async () => {
  await truncateAll(prisma);
  file = new FileEnMemoire();
  relais = new OutboxRelaisService(
    prisma as never,
    { relaisActif: true, intervalleMs: 1_000, tailleLot: 10, tentativesMax: 3, delaiRepriseMs: 60_000 },
    { host: 'redis', port: 6379 },
    registreOutboxParDefaut,
    file,
  );
  suivi = new SuiviEnvoisService(prisma as never, registreOutboxParDefaut, file);
});
afterAll(() => prisma.$disconnect());

const inscrire = (utilisateurIdnumber: string) =>
  prisma.outboxEvent.create({
    data: {
      aggregateId: 'cc-1',
      eventType: 'MOODLE_INSCRIPTION_SYNC',
      payload: { coursIdnumber: 'cc-1', utilisateurIdnumber, role: 'ENSEIGNANT' },
    },
  });
const etat = (utilisateur: string) =>
  suivi.dernierEtat('cc-1', 'MOODLE_INSCRIPTION_SYNC', { path: ['utilisateurIdnumber'], equals: utilisateur });

it('envoi abandonné par le worker : visible, relançable, puis réussi', async () => {
  const admin = await prisma.utilisateur.create({
    data: { nom: 'Admin', prenom: 'A', email: `admin-${Date.now()}@t.local`, motDePasseHash: 'x' },
  });
  const { id } = await inscrire('ens-1');
  await expect(etat('ens-1')).resolves.toBe('EN_COURS');

  await relais.executerCycle();
  await expect(etat('ens-1')).resolves.toBe('EN_COURS');

  file.jobs.set(id, 'ECHEC');
  await expect(etat('ens-1')).resolves.toBe('ECHEC');
  await expect(relais.releverEchecs()).resolves.toBe(1);
  await expect(prisma.outboxEvent.findUniqueOrThrow({ where: { id } })).resolves.toMatchObject({
    status: OutboxEventStatus.FAILED,
    lastError: expect.stringContaining('moodle_indisponible'),
  });
  await expect(etat('ens-1')).resolves.toBe('ECHEC');
  // Second relevé : rien de plus.
  await expect(relais.releverEchecs()).resolves.toBe(0);

  const audit = { record: jest.fn() };
  await new OutboxAdminService(prisma as never, audit as never).relancer(id, admin.id);
  await relais.executerCycle();
  expect(file.jobs.get(id)).toBe('EN_COURS');
  file.jobs.set(id, 'TERMINE');
  await expect(etat('ens-1')).resolves.toBe('REUSSI');
});

it('suit la bonne personne, et son envoi le plus récent', async () => {
  const premier = await inscrire('ens-1');
  await inscrire('etu-1');
  await expect(etat('ens-2')).resolves.toBeNull();

  await prisma.outboxEvent.update({ where: { id: premier.id }, data: { status: 'FAILED' } });
  await expect(etat('ens-1')).resolves.toBe('ECHEC');
  await inscrire('ens-1');
  await expect(etat('ens-1')).resolves.toBe('EN_COURS');
});

it('laisse en place l’échec d’un job inconnu de cette base', async () => {
  file.jobs.set('job-d-une-autre-base', 'ECHEC');
  await expect(relais.releverEchecs()).resolves.toBe(0);
  expect(file.jobs.has('job-d-une-autre-base')).toBe(true);
});
