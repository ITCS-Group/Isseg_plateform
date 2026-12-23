import { createHash } from 'node:crypto';
import { Job, UnrecoverableError, Worker } from 'bullmq';
import { DOCUMENTS_PDF_QUEUE_NAME, TENTATIVES_DOCUMENTS_PDF } from './documents-pdf.constants';
import {
  type JournalDocumentsPdf,
  createDocumentsPdfWorker,
  creerProcesseurDocumentsPdf,
} from './documents-pdf.worker';

// Aucun Redis : le Worker BullMQ est remplacé par un simulacre, le reste de
// BullMQ (UnrecoverableError) est conservé.
jest.mock('bullmq', () => {
  const reel = jest.requireActual('bullmq');
  return {
    ...reel,
    Worker: jest.fn().mockImplementation(() => ({
      on: jest.fn(),
      close: jest.fn().mockResolvedValue(undefined),
    })),
  };
});

const EVENT_ID = '8b6f2a1e-4c3d-4f5a-9b8c-7d6e5f4a3b2c';
const DOCUMENT_ID = '6f1c1d2e-3b4a-4c5d-8e9f-0a1b2c3d4e5f';
const SECRET = 'secret-de-service-de-test-0123456789';
const JETON = 'J'.repeat(32);
const CONFIG = {
  urlApi: 'http://api:3001/api/v1',
  secret: SECRET,
  urlVerification: 'https://isseg.example/api/v1/documents/verification',
  delaiExpirationMs: 5_000,
};

/** Valeurs qui ne doivent jamais apparaître dans un journal ni une erreur. */
const SENSIBLE = 'Mariama Diallo, née le 01/01/2000';

function contenu(surcharge: Record<string, unknown> = {}) {
  return {
    id: DOCUMENT_ID,
    numero: 'DEMO-2026-00007',
    modele: 'DEMONSTRATION_V1',
    statut: 'DEMANDE',
    jetonVerification: JETON,
    demandeLe: '2026-12-23T10:00:00.000Z',
    donnees: { titre: 'Attestation', texte: SENSIBLE },
    ...surcharge,
  };
}

function job(
  data: unknown = {
    eventId: EVENT_ID,
    eventType: 'DocumentGenerationDemandee',
    aggregateId: DOCUMENT_ID,
    createdAt: '2026-12-23T10:00:00.000Z',
    payload: { documentId: DOCUMENT_ID },
  },
  { attemptsMade = 0, attempts = TENTATIVES_DOCUMENTS_PDF }: { attemptsMade?: number; attempts?: number } = {},
): Job {
  return { id: EVENT_ID, name: 'DocumentGenerationDemandee', data, attemptsMade, opts: { attempts } } as unknown as Job;
}

type Reponses = Partial<Record<'contenu' | 'fichier' | 'echec', () => Response | Promise<Response>>>;

function json(statut: number, corps: unknown): Response {
  return new Response(JSON.stringify(corps), { status: statut });
}

function construire(reponses: Reponses) {
  const journalLignes: string[] = [];
  const journal: JournalDocumentsPdf = {
    info: (m) => journalLignes.push(m),
    warn: (m) => journalLignes.push(m),
    error: (m) => journalLignes.push(m),
  };
  const fetchSimule = jest.fn(async (url: string, _init?: RequestInit) => {
    const etape = url.split('/').pop() as keyof Reponses;
    const fournisseur = reponses[etape];
    if (!fournisseur) throw new Error(`appel inattendu : ${etape}`);
    return fournisseur();
  });
  const processeur = creerProcesseurDocumentsPdf({
    config: CONFIG,
    journal,
    fetch: fetchSimule as unknown as typeof fetch,
    maintenant: () => 0,
  });
  const appels = (etape: string) =>
    fetchSimule.mock.calls
      .filter(([url]) => url.endsWith(`/${etape}`))
      .map(([url, init]) => [url, init as RequestInit & { body: string | FormData }] as const);
  return { processeur, fetchSimule, journalLignes, appels };
}

function sansFuite(lignes: string[], erreur?: unknown) {
  const texte = [...lignes, erreur instanceof Error ? erreur.message : ''].join('\n');
  expect(texte).not.toContain(SECRET);
  expect(texte).not.toContain(JETON);
  expect(texte).not.toContain('Mariama');
}

describe('creerProcesseurDocumentsPdf', () => {
  it('génère le PDF et le dépose avec son empreinte', async () => {
    const { processeur, appels, journalLignes } = construire({
      contenu: () => json(200, contenu()),
      fichier: () => json(200, { statut: 'GENERE' }),
    });

    const resultat = await processeur(job());

    expect(resultat).toMatchObject({ issue: 'GENERE', numero: 'DEMO-2026-00007' });
    const formulaire = appels('fichier')[0][1].body as FormData;
    const pdf = Buffer.from(await (formulaire.get('fichier') as File).arrayBuffer());
    expect(pdf.subarray(0, 5).toString('latin1')).toBe('%PDF-');
    const sha = createHash('sha256').update(pdf).digest('hex');
    expect(formulaire.get('sha256')).toBe(sha);
    expect(resultat.sha256).toBe(sha);
    expect(appels('echec')).toHaveLength(0);
    sansFuite(journalLignes);
  });

  it('rejeu : même PDF, même empreinte', async () => {
    const a = construire({ contenu: () => json(200, contenu()), fichier: () => json(200, { statut: 'GENERE' }) });
    const b = construire({ contenu: () => json(200, contenu()), fichier: () => json(200, { statut: 'GENERE' }) });
    const [ra, rb] = [await a.processeur(job()), await b.processeur(job({ ...job().data }, { attemptsMade: 1 }))];
    expect(ra.sha256).toBe(rb.sha256);
  });

  it.each(['GENERE', 'ECHEC'])('document déjà %s : job terminé sans rien produire', async (statut) => {
    const { processeur, appels } = construire({ contenu: () => json(200, contenu({ statut, donnees: null })) });
    await expect(processeur(job())).resolves.toMatchObject({ issue: 'DEJA_TRAITE' });
    expect(appels('fichier')).toHaveLength(0);
  });

  it('modèle inconnu : échec signalé à l’API puis UnrecoverableError', async () => {
    const { processeur, appels, journalLignes } = construire({
      contenu: () => json(200, contenu({ modele: 'RELEVE_NOTES_V9' })),
      echec: () => json(200, { statut: 'ECHEC' }),
    });
    const erreur = await processeur(job()).catch((e: unknown) => e);
    expect(erreur).toBeInstanceOf(UnrecoverableError);
    expect(JSON.parse(appels('echec')[0][1].body as string).motif).toContain('RELEVE_NOTES_V9');
    expect(journalLignes.some((l) => l.includes('resultat=echec_signale'))).toBe(true);
  });

  it('données non conformes : échec signalé sans citer les valeurs', async () => {
    const { processeur, appels, journalLignes } = construire({
      contenu: () => json(200, contenu({ donnees: { titre: SENSIBLE } })),
      echec: () => json(200, { statut: 'ECHEC' }),
    });
    const erreur = await processeur(job()).catch((e: unknown) => e);
    expect(erreur).toBeInstanceOf(UnrecoverableError);
    expect(appels('echec')).toHaveLength(1);
    expect(appels('echec')[0][1].body).not.toContain('Mariama');
    sansFuite(journalLignes, erreur);
  });

  it('API indisponible avant la dernière tentative : erreur ordinaire, aucun échec signalé', async () => {
    const { processeur, appels } = construire({ contenu: () => json(503, {}) });
    const erreur = await processeur(job()).catch((e: unknown) => e);
    expect(erreur).toBeInstanceOf(Error);
    expect(erreur).not.toBeInstanceOf(UnrecoverableError);
    expect(appels('echec')).toHaveLength(0);
  });

  it('dépôt en échec à la dernière tentative : échec signalé, jamais silencieux', async () => {
    const { processeur, appels } = construire({
      contenu: () => json(200, contenu()),
      fichier: () => json(502, {}),
      echec: () => json(200, { statut: 'ECHEC' }),
    });
    const erreur = await processeur(job(undefined, { attemptsMade: 2 })).catch((e: unknown) => e);
    expect(erreur).toBeInstanceOf(UnrecoverableError);
    expect(JSON.parse(appels('echec')[0][1].body as string).motif).toContain('tentatives épuisées');
  });

  it('dépôt refusé (413) : échec définitif signalé', async () => {
    const { processeur, appels } = construire({
      contenu: () => json(200, contenu()),
      fichier: () => json(413, {}),
      echec: () => json(200, { statut: 'ECHEC' }),
    });
    await expect(processeur(job())).rejects.toBeInstanceOf(UnrecoverableError);
    expect(appels('echec')).toHaveLength(1);
  });

  it('dépôt en conflit (409) : document déjà traité, job terminé', async () => {
    const { processeur } = construire({ contenu: () => json(200, contenu()), fichier: () => json(409, {}) });
    await expect(processeur(job())).resolves.toMatchObject({ issue: 'DEJA_TRAITE' });
  });

  it('document introuvable (404) : UnrecoverableError sans signalement', async () => {
    const { processeur, appels } = construire({ contenu: () => json(404, {}) });
    await expect(processeur(job())).rejects.toBeInstanceOf(UnrecoverableError);
    expect(appels('echec')).toHaveLength(0);
  });

  it('signalement lui-même en échec : journalisé, le job échoue quand même', async () => {
    const { processeur, journalLignes } = construire({
      contenu: () => json(200, contenu({ modele: 'INCONNU_V1' })),
      echec: () => {
        throw new TypeError('fetch failed');
      },
    });
    await expect(processeur(job())).rejects.toBeInstanceOf(UnrecoverableError);
    expect(journalLignes.some((l) => l.includes('resultat=echec_non_signale'))).toBe(true);
  });

  it.each([
    ['type inattendu', { eventId: EVENT_ID, eventType: 'AUTRE', payload: { documentId: DOCUMENT_ID } }],
    ['documentId absent', { eventId: EVENT_ID, eventType: 'DocumentGenerationDemandee', payload: {} }],
    ['données non objet', 'texte'],
  ])('données de job invalides (%s) : UnrecoverableError, aucun appel', async (_cas, data) => {
    const { processeur, fetchSimule } = construire({});
    await expect(processeur(job(data))).rejects.toBeInstanceOf(UnrecoverableError);
    expect(fetchSimule).not.toHaveBeenCalled();
  });
});

describe('createDocumentsPdfWorker', () => {
  const journal = { info: jest.fn(), warn: jest.fn(), error: jest.fn() };

  it('désactivé : aucun consommateur, aucune connexion', () => {
    expect(createDocumentsPdfWorker({ actif: false }, journal)).toBeUndefined();
    expect(Worker).not.toHaveBeenCalled();
  });

  it('actif : consommateur de la file documents-pdf avec la concurrence configurée', async () => {
    const consommateur = createDocumentsPdfWorker({ actif: true, ...CONFIG, concurrence: 3 }, journal);
    expect(Worker).toHaveBeenCalledWith(
      DOCUMENTS_PDF_QUEUE_NAME,
      expect.any(Function),
      expect.objectContaining({ concurrency: 3 }),
    );
    await expect(consommateur?.fermer()).resolves.toBeUndefined();
  });
});
