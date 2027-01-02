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
  private readonly fileDuJob = new Map<string, string>();
  async publier(file: string, _nom: string, _donnees: unknown, { jobId }: { jobId: string }) {
    if (this.jobs.has(jobId)) return;
    this.jobs.set(jobId, 'EN_COURS');
    this.fileDuJob.set(jobId, file);
  }
  async echecs(file: string): Promise<EchecTraitement[]> {
    return [...this.jobs]
      .filter(([id, e]) => e === 'ECHEC' && (this.fileDuJob.get(id) ?? 'moodle-sync') === file)
      .map(([id]) => ({ id, motif: 'moodle_indisponible' }));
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

describe('PDF abandonné par le worker', () => {
  /** Document en attente, avec une demande publiée puis abandonnée. */
  async function documentAbandonne() {
    const demandeur = await prisma.utilisateur.create({
      data: { nom: 'Demandeur', prenom: 'D', email: `dem-${Date.now()}@t.local`, motDePasseHash: 'x' },
    });
    const registre = await prisma.registreNumerotation.create({
      data: { code: 'RELEVE_TEST', libelle: 'Relevés', prefixe: 'RT', chiffres: 5 },
    });
    const document = await prisma.documentGenere.create({
      data: {
        registreId: registre.id,
        annee: 2027,
        sequence: 1,
        numero: 'RT-2027-00001',
        modele: 'DEMONSTRATION_V1',
        donnees: { titre: 'Titre', texte: 'Texte' },
        jetonVerification: 'a'.repeat(32),
        demandeurId: demandeur.id,
      },
    });
    const evenement = await demander(document.id);
    await relais.executerCycle();
    file.jobs.set(evenement.id, 'ECHEC');
    return { document, evenement, demandeur };
  }
  const demander = (documentId: string) =>
    prisma.outboxEvent.create({
      data: { aggregateId: documentId, eventType: 'DocumentGenerationDemandee', payload: { documentId } },
    });
  const statut = async (id: string) => (await prisma.outboxEvent.findUniqueOrThrow({ where: { id } })).status;

  it('échec jamais signalé à l’API : visible et relançable', async () => {
    const { evenement, demandeur } = await documentAbandonne();

    await expect(relais.releverEchecs()).resolves.toBe(1);
    await expect(statut(evenement.id)).resolves.toBe('FAILED');

    await new OutboxAdminService(prisma as never, { record: jest.fn() } as never).relancer(evenement.id, demandeur.id);
    await relais.executerCycle();
    expect(file.jobs.get(evenement.id)).toBe('EN_COURS');
  });

  it('échec signalé : le document se relance depuis sa fiche, l’événement ne change pas', async () => {
    const { document, evenement } = await documentAbandonne();
    await prisma.documentGenere.update({
      where: { id: document.id },
      data: { statut: 'ECHEC', motifEchec: 'Rendu PDF impossible' },
    });

    await expect(relais.releverEchecs()).resolves.toBe(0);
    await expect(statut(evenement.id)).resolves.toBe('PROCESSED');
    expect(file.jobs.has(evenement.id)).toBe(false);
  });

  it('document déjà relancé depuis sa fiche : l’ancienne demande ne repart pas en échec', async () => {
    const { document, evenement } = await documentAbandonne();
    await demander(document.id);

    await expect(relais.releverEchecs()).resolves.toBe(0);
    await expect(statut(evenement.id)).resolves.toBe('PROCESSED');
  });
});
