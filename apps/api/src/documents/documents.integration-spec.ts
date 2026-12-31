import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { type PrismaClient, StatutDocumentGenere } from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../test/prisma-test-client';
import type { AuthenticatedUser } from '../auth/interfaces/auth.interfaces';
import { AuditService } from '../common/audit/audit.service';
import { OutboxService } from '../outbox/outbox.service';
import { lireConfigStockage } from '../storage/storage.config';
import { creerPilotesDisponibles } from '../storage/storage.module';
import { StorageService } from '../storage/storage.service';
import { DocumentsInterneService } from './documents-interne.service';
import { type DemandeDocument, DocumentsService } from './documents.service';
import { NumerotationService } from './numerotation.service';
import { RegistresService } from './registres.service';

/**
 * Numérotation et documents générés (B-06a) sur une vraie base : unicité et
 * continuité des numéros sous concurrence, remise à 1 au 1er janvier,
 * cycle DEMANDE → GENERE / ECHEC avec archivage réel (pilote local dans un
 * répertoire temporaire), idempotence des dépôts du worker, contraintes CHECK.
 */

let prisma: PrismaClient;
let documents: DocumentsService;
let interne: DocumentsInterneService;
let storage: StorageService;
let repertoire: string;
let demandeurId: string;
let seq = 0;

const PDF = Buffer.from('%PDF-1.7\nDocument de test B-06\n%%EOF\n', 'latin1');
const SHA = createHash('sha256').update(PDF).digest('hex');
const recu = (contenu = PDF) => ({
  originalname: 'x.pdf',
  mimetype: 'application/pdf',
  size: contenu.length,
  buffer: contenu,
});

function utilisateur(id: string, roles: string[] = []): AuthenticatedUser {
  return { id, email: `${id}@t.local`, nom: 'N', prenom: 'P', estActif: true, roles, permissions: [] };
}

async function registre(chiffres = 5): Promise<string> {
  const n = seq++;
  const code = `REG_${n}`;
  await prisma.registreNumerotation.create({
    data: { code, libelle: `Registre ${n}`, prefixe: `P${n}`, chiffres },
  });
  return code;
}

function demande(code: string, date?: Date): DemandeDocument {
  return {
    registre: code,
    modele: 'DEMONSTRATION_V1',
    donnees: { titre: 'Titre', texte: 'Texte' },
    demandeurId,
    date,
  };
}

/** Demande dans sa propre transaction, comme le ferait un module métier. */
function demander(d: DemandeDocument) {
  return prisma.$transaction((tx) => documents.demander(tx, d), { timeout: 30_000, maxWait: 30_000 });
}

beforeAll(() => {
  prisma = createTestPrisma();
  repertoire = mkdtempSync(join(tmpdir(), 'isseg-b06-'));
  const config = lireConfigStockage({ STORAGE_DRIVER: 'local', STORAGE_LOCAL_DIR: repertoire });
  const audit = new AuditService();
  storage = new StorageService(prisma as never, audit, creerPilotesDisponibles(config), config);
  documents = new DocumentsService(
    prisma as never,
    audit,
    new OutboxService(),
    new NumerotationService(),
    storage,
  );
  documents.onModuleInit();
  interne = new DocumentsInterneService(prisma as never, audit, storage);
});

afterAll(async () => {
  await prisma.$disconnect();
  rmSync(repertoire, { recursive: true, force: true });
});

beforeEach(async () => {
  await truncateAll(prisma);
  const user = await prisma.utilisateur.create({
    data: { nom: 'D', prenom: 'P', email: `demandeur-${seq++}@t.local`, motDePasseHash: 'x' },
  });
  demandeurId = user.id;
});

describe('Intégration — numérotation (B-06a)', () => {
  it('attributions simultanées : aucun doublon, aucun trou', async () => {
    const code = await registre();
    const date = new Date('2026-06-01T12:00:00Z');
    const N = 15;

    const resultats = await Promise.all(Array.from({ length: N }, () => demander(demande(code, date))));

    const numeros = resultats.map((r) => r.numero).sort();
    expect(new Set(numeros).size).toBe(N);
    const sequences = (
      await prisma.documentGenere.findMany({ select: { sequence: true }, orderBy: { sequence: 'asc' } })
    ).map((d) => d.sequence);
    expect(sequences).toEqual(Array.from({ length: N }, (_v, i) => i + 1));
    const compteur = await prisma.compteurNumerotation.findFirstOrThrow();
    expect(compteur).toMatchObject({ annee: 2026, dernier: N });
    // Les transactions sont sérialisées sur la ligne du compteur : délai large.
  }, 120_000);

  it('transaction annulée : le numéro n’est pas consommé (pas de trou)', async () => {
    const code = await registre();
    const date = new Date('2026-06-01T12:00:00Z');

    await expect(
      prisma.$transaction(async (tx) => {
        await documents.demander(tx, demande(code, date));
        throw new Error('mutation métier refusée');
      }),
    ).rejects.toThrow('mutation métier refusée');

    const { numero } = await demander(demande(code, date));
    expect(numero).toBe(`P${seq - 1}-2026-00001`);
    expect(await prisma.outboxEvent.count()).toBe(1);
  });

  it('la séquence repart à 1 au 1er janvier (heure de Conakry, UTC)', async () => {
    const code = await registre(3);
    const prefixe = `P${seq - 1}`;
    const a = await demander(demande(code, new Date('2026-12-31T23:59:59Z')));
    const b = await demander(demande(code, new Date('2026-12-31T23:59:59Z')));
    const c = await demander(demande(code, new Date('2027-01-01T00:00:00Z')));
    expect([a.numero, b.numero, c.numero]).toEqual([
      `${prefixe}-2026-001`,
      `${prefixe}-2026-002`,
      `${prefixe}-2027-001`,
    ]);
  });

  it('registre inactif ou inconnu : refus, rien n’est écrit', async () => {
    const code = await registre();
    await prisma.registreNumerotation.update({ where: { code }, data: { actif: false } });
    await expect(demander(demande(code))).rejects.toThrow('inactif');
    await expect(demander(demande('INCONNU'))).rejects.toBeInstanceOf(NotFoundException);
    expect(await prisma.documentGenere.count()).toBe(0);
    expect(await prisma.compteurNumerotation.count()).toBe(0);
  });
});

describe('Intégration — registres de numérotation', () => {
  it('même préfixe : un seul registre créé, y compris en simultané ou si le premier est inactif', async () => {
    const registres = new RegistresService(prisma as never, new AuditService());
    const creer = (code: string, prefixe = 'RN') =>
      registres.creer({ code, libelle: `Registre ${code}`, prefixe }, demandeurId);

    const issues = await Promise.allSettled(['REG_A', 'REG_B', 'REG_C'].map((code) => creer(code)));
    const refus = issues.filter((i): i is PromiseRejectedResult => i.status === 'rejected');
    expect(refus).toHaveLength(2);
    for (const r of refus) expect(r.reason).toBeInstanceOf(ConflictException);

    const [premier] = await prisma.registreNumerotation.findMany({ where: { prefixe: 'RN' } });
    await registres.modifier(premier.id, { actif: false }, demandeurId);
    await expect(creer('REG_D')).rejects.toThrow(new RegExp(premier.code));

    // Un préfixe qui en prolonge un autre ne donne jamais le même numéro.
    await expect(creer('REG_E', 'RN-M')).resolves.toMatchObject({ prefixe: 'RN-M' });
    expect(await prisma.registreNumerotation.count()).toBe(2);
  });
});

describe('Intégration — cycle de vie d’un document (B-06a)', () => {
  it('DEMANDE → GENERE : événement, archivage, audit, vérification publique, lecture', async () => {
    const code = await registre();
    const { id, jetonVerification } = await demander(demande(code));

    const evenement = await prisma.outboxEvent.findFirstOrThrow({ where: { aggregateId: id } });
    expect(evenement).toMatchObject({
      eventType: 'DocumentGenerationDemandee',
      payload: { documentId: id },
    });

    const contenu = await interne.contenu(id);
    expect(contenu).toMatchObject({ statut: 'DEMANDE', donnees: { titre: 'Titre', texte: 'Texte' } });

    const etat = await interne.deposerFichier(id, recu(), SHA);
    expect(etat).toMatchObject({ statut: 'GENERE', sha256: SHA, modifie: true });

    const document = await prisma.documentGenere.findUniqueOrThrow({ where: { id } });
    expect(document).toMatchObject({ statut: 'GENERE', sha256: SHA, fichierId: etat.fichierId });
    expect(document.genereLe).toBeInstanceOf(Date);
    const fichier = await prisma.fichierStocke.findUniqueOrThrow({ where: { id: etat.fichierId! } });
    expect(fichier).toMatchObject({
      sha256: SHA,
      typeMime: 'application/pdf',
      deposeParId: demandeurId,
      entity: 'DocumentGenere',
      entityId: id,
    });
    const audits = await prisma.auditLog.findMany({
      where: { entity: 'DocumentGenere', entityId: id },
      orderBy: { createdAt: 'asc' },
    });
    expect(audits.map((a) => a.action)).toEqual(['CREATE', 'UPDATE']);
    expect(JSON.stringify(audits)).not.toContain('Texte');

    // Après génération, le worker ne relit plus les données.
    expect((await interne.contenu(id)).donnees).toBeNull();

    await expect(documents.verifier(jetonVerification)).resolves.toMatchObject({
      numero: document.numero,
      type: `Registre ${seq - 1}`,
      sha256: SHA,
      valide: true,
    });

    // PDF : le demandeur le lit (déposant) ; ni un tiers ni ADMIN sans règle.
    await expect(storage.trouver(etat.fichierId!, utilisateur(demandeurId))).resolves.toBeDefined();
    await expect(storage.trouver(etat.fichierId!, utilisateur('admin', ['ADMIN']))).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('dépôt rejoué ou simultané : un seul fichier, même issue', async () => {
    const code = await registre();
    const { id } = await demander(demande(code));

    const [a, b] = await Promise.all([
      interne.deposerFichier(id, recu(), SHA),
      interne.deposerFichier(id, recu(), SHA),
    ]);
    expect([a.modifie, b.modifie].sort()).toEqual([false, true]);
    expect(a.fichierId).toBe(b.fichierId);

    const rejeu = await interne.deposerFichier(id, recu(), SHA);
    expect(rejeu).toMatchObject({ modifie: false, fichierId: a.fichierId });
    expect(await prisma.fichierStocke.count({ where: { entityId: id } })).toBe(1);
  });

  it('ECHEC puis relance : même numéro, nouvel événement, motif effacé', async () => {
    const code = await registre();
    const { id, numero } = await demander(demande(code));

    await interne.signalerEchec(id, 'Modèle inconnu');
    await expect(interne.signalerEchec(id, 'Modèle inconnu')).resolves.toMatchObject({ modifie: false });
    await expect(interne.deposerFichier(id, recu(), SHA)).rejects.toThrow('aucun PDF attendu');
    await expect(documents.verifier((await documents.findOne(id, utilisateur(demandeurId))).jetonVerification))
      .resolves.toMatchObject({ valide: false });

    const relance = await documents.relancer(id, demandeurId);
    expect(relance).toMatchObject({ numero, statut: 'DEMANDE', motifEchec: null });
    expect(await prisma.outboxEvent.count({ where: { aggregateId: id } })).toBe(2);
    expect(await prisma.compteurNumerotation.findFirstOrThrow()).toMatchObject({ dernier: 1 });
  });

  it('révocation simultanée : un seul effet ; non valide, archive conservée, audit sans motif', async () => {
    const code = await registre();
    const { id, numero, jetonVerification } = await demander(demande(code));
    const { fichierId } = await interne.deposerFichier(id, recu(), SHA);

    const issues = await Promise.allSettled([
      documents.revoquerParAdmin(id, 'Établi par erreur', demandeurId),
      documents.revoquerParAdmin(id, 'Établi par erreur', demandeurId),
    ]);
    expect(issues.map((i) => i.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(issues.find((i) => i.status === 'rejected')).toMatchObject({
      reason: expect.any(ConflictException),
    });

    expect(await documents.verifier(jetonVerification)).toEqual({
      numero,
      type: expect.any(String),
      date: expect.any(Date),
      sha256: SHA,
      valide: false,
      revoqueLe: expect.any(Date),
    });
    await expect(documents.findOne(id, utilisateur(demandeurId))).resolves.toMatchObject({
      statut: 'GENERE',
      motifRevocation: 'Établi par erreur',
    });
    await expect(storage.trouver(fichierId!, utilisateur(demandeurId))).resolves.toBeDefined();
    const audits = await prisma.auditLog.findMany({ where: { entity: 'DocumentGenere', entityId: id } });
    expect(audits).toHaveLength(3);
    expect(JSON.stringify(audits)).not.toContain('Établi par erreur');
  });

  it('révoqué avant la génération : le PDF déposé est archivé, jamais valide ; plus de relance', async () => {
    const code = await registre();
    const a = await demander(demande(code));
    await documents.revoquerParAdmin(a.id, 'Demande erronée', demandeurId);
    await expect(interne.deposerFichier(a.id, recu(), SHA)).resolves.toMatchObject({ statut: 'GENERE' });
    await expect(documents.verifier(a.jetonVerification)).resolves.toMatchObject({ valide: false });

    const b = await demander(demande(code));
    await interne.signalerEchec(b.id, 'Modèle inconnu');
    await documents.revoquerParAdmin(b.id, 'Demande erronée', demandeurId);
    await expect(documents.relancer(b.id, demandeurId)).rejects.toThrow(/révoqué/);
  });

  it('transaction du module annulée : le document n’est pas révoqué', async () => {
    const { id } = await demander(demande(await registre()));
    await expect(
      prisma.$transaction(async (tx) => {
        await documents.revoquer(tx, { documentId: id, motif: 'x', acteurId: demandeurId });
        throw new Error('échec métier');
      }),
    ).rejects.toThrow('échec métier');
    expect((await prisma.documentGenere.findUniqueOrThrow({ where: { id } })).revoqueLe).toBeNull();
  });

  it('contrainte CHECK : une révocation porte date, auteur et motif non vide', async () => {
    const { id } = await demander(demande(await registre()));
    const revoqueLe = new Date();
    for (const data of [
      { revoqueLe },
      { motifRevocation: 'x' },
      { revoqueLe, revoqueParId: demandeurId },
      { revoqueLe, revoqueParId: demandeurId, motifRevocation: '  ' },
    ]) {
      await expect(prisma.documentGenere.update({ where: { id }, data })).rejects.toThrow();
    }
  });

  it('contraintes CHECK : un document GENERE a toujours son empreinte, un ECHEC son motif', async () => {
    const code = await registre();
    const { id } = await demander(demande(code));

    await expect(
      prisma.documentGenere.update({ where: { id }, data: { statut: StatutDocumentGenere.GENERE } }),
    ).rejects.toThrow();
    await expect(
      prisma.documentGenere.update({ where: { id }, data: { statut: StatutDocumentGenere.ECHEC } }),
    ).rejects.toThrow();
    await expect(
      prisma.registreNumerotation.create({ data: { code: 'bas_de_casse', libelle: 'x', prefixe: 'X' } }),
    ).rejects.toThrow();
    await expect(
      prisma.registreNumerotation.create({ data: { code: 'TROP_COURT', libelle: 'x', prefixe: 'X', chiffres: 2 } }),
    ).rejects.toThrow();
  });
});
