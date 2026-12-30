import { ConflictException, NotFoundException, UnprocessableEntityException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { createTestPrisma, truncateAll } from '../../test/prisma-test-client';
import { AuditService } from '../common/audit/audit.service';
import type { RegleLectureDocument } from '../documents/documents.service';
import { DocumentsService } from '../documents/documents.service';
import { NumerotationService } from '../documents/numerotation.service';
import { OutboxService } from '../outbox/outbox.service';
import { CertificatsService, ENTITE_PARTICIPANT, REGISTRE_CERTIFICAT } from './certificats.service';
import { lireConfigCertifications } from './certifications.config';
import type { ParticipantDto } from './dto/certifications.dto';
import { ParticipantsService } from './participants.service';
import { SessionsService } from './sessions.service';

/**
 * Certifications du CIP sur une vraie base : journées, présences, résultat,
 * certificats numérotés, concurrence et traces.
 */

const PAGE = { page: 1, limit: 100 };
const SESSION = { intitule: 'Administration scolaire', dateDebut: '2027-01-11', dateFin: '2027-09-30' };
const JOURS = ['2027-01-11', '2027-01-12', '2027-01-13'];
let seq = 0;
const uid = (p: string) => `${p}-${Date.now()}-${seq++}`;

let prisma: PrismaClient;
let documents: DocumentsService;
let sessions: SessionsService;
let participants: ParticipantsService;
let certificats: CertificatsService;
let acteur: string;
let sessionId: string;
let journees: string[];

const creerRegistre = () =>
  prisma.registreNumerotation.create({ data: { code: REGISTRE_CERTIFICAT, libelle: 'Certificat du CIP', prefixe: 'CIP' } });

const inscrire = (nom = uid('Camara')) =>
  participants.inscrire(sessionId, { nom, prenom: 'Mariama', dateNaissance: '1990-05-14' }, acteur);

/** Une présence par journée de la session, dans l'ordre. */
async function relever(id: string, presences: boolean[]): Promise<ParticipantDto> {
  for (const [i, present] of presences.entries()) {
    await sessions.relever(journees[i], { presences: [{ participantId: id, present }] }, acteur);
  }
  return participants.detail(id);
}

const prononcer = (p: ParticipantDto, reussi: boolean, motif?: string) =>
  participants.prononcer(p.id, { reussi, motif, version: p.version }, acteur);

const reussite = async (nom?: string) =>
  prononcer(await relever((await inscrire(nom)).id, [true, true, true]), true);

beforeAll(() => {
  prisma = createTestPrisma();
  const audit = new AuditService();
  documents = new DocumentsService(prisma as never, audit, new OutboxService(), new NumerotationService(), {} as never);
  certificats = new CertificatsService(prisma as never, documents, lireConfigCertifications({}));
  sessions = new SessionsService(prisma as never, audit, certificats);
  participants = new ParticipantsService(prisma as never, audit, certificats);
});

afterAll(() => prisma.$disconnect());

beforeEach(async () => {
  await truncateAll(prisma);
  acteur = (
    await prisma.utilisateur.create({
      data: { nom: 'Sow', prenom: 'A', email: `${uid('u')}@t.local`, motDePasseHash: 'x' },
    })
  ).id;
  sessionId = (await sessions.creer({ ...SESSION, assiduiteMinimum: 60 }, acteur)).id;
  journees = (await sessions.ajouterJournees(sessionId, { dates: JOURS }, acteur)).journees.map((j) => j.id);
});

describe('Session et journées', () => {
  it('dates cohérentes, journées uniques et dans la session', async () => {
    await expect(sessions.creer({ ...SESSION, dateFin: '2027-01-10' }, acteur)).rejects.toThrow(/doit suivre/);
    await expect(sessions.ajouterJournees(sessionId, { dates: ['2027-10-01'] }, acteur)).rejects.toThrow(/hors de la session/);
    await expect(sessions.ajouterJournees(sessionId, { dates: [JOURS[1]] }, acteur)).rejects.toThrow(/figure déjà/);
    await expect(
      sessions.modifier(sessionId, { ...SESSION, dateDebut: '2027-01-12', assiduiteMinimum: 60, version: 1 }, acteur),
    ).rejects.toThrow('La journée du 11/01/2027 serait hors de la session');
    const apres = await sessions.modifier(sessionId, { ...SESSION, intitule: 'Autre', version: 1 }, acteur);
    expect(apres).toMatchObject({ intitule: 'Autre', assiduiteMinimum: null, version: 2 });
    await expect(sessions.modifier(sessionId, { ...SESSION, version: 1 }, acteur)).rejects.toThrow(/entre-temps/);
  });

  it('une journée relevée ne se retire plus ; tout se fige au premier résultat', async () => {
    const p = await relever((await inscrire()).id, [true, true]);
    await expect(sessions.retirerJournee(journees[0], acteur)).rejects.toThrow(/présences sont relevées/);
    expect((await sessions.retirerJournee(journees[2], acteur)).journees).toHaveLength(2);
    await prononcer(p, true);
    await expect(sessions.ajouterJournees(sessionId, { dates: ['2027-02-01'] }, acteur)).rejects.toThrow(/déjà prononcé/);
    await expect(
      sessions.modifier(sessionId, { ...SESSION, assiduiteMinimum: 90, version: 1 }, acteur),
    ).rejects.toThrow(/assiduité exigée ne change plus/);
    // Le reste de la session se corrige encore.
    await sessions.modifier(sessionId, { ...SESSION, intitule: 'Corrigé', assiduiteMinimum: 60, version: 1 }, acteur);
  });
});

describe('Participants et présences', () => {
  it('une inscription par personne, même saisie autrement ou en même temps', async () => {
    const essais = await Promise.allSettled([inscrire('Diallo-Bah'), inscrire('DIALLO BAH')]);
    expect(essais.map((e) => e.status).sort()).toEqual(['fulfilled', 'rejected']);
    await expect(inscrire('diallo bah')).rejects.toThrow(ConflictException);
  });

  it('feuille de présence : relevée, corrigée, tracée ; rien d’écrit si rien ne change', async () => {
    const [a, b] = [await inscrire('Bah'), await inscrire('Sylla')];
    const saisir = (presentA: boolean) =>
      sessions.relever(
        journees[0],
        { presences: [{ participantId: a.id, present: presentA }, { participantId: b.id, present: false }] },
        acteur,
      );
    await saisir(true);
    await saisir(true);
    await saisir(false);
    const feuille = await sessions.presences(journees[0], PAGE);
    expect(feuille.data.map((p) => [p.nom, p.present, p.fige])).toEqual([['Bah', false, false], ['Sylla', false, false]]);
    expect((await sessions.presences(journees[1], PAGE)).data[0].present).toBeNull();
    const traces = await prisma.auditLog.findMany({ where: { entityId: sessionId }, orderBy: { createdAt: 'asc' } });
    const presences = traces.flatMap((t) => (t.details as { presences?: unknown[] }).presences ?? []);
    expect(presences).toEqual([
      expect.objectContaining({ avant: null }),
      expect.objectContaining({ avant: null }),
      { participantId: a.id, avant: true, apres: false },
    ]);
    expect((await sessions.detail(sessionId)).journees[0]).toMatchObject({ relevees: 2, presents: 0 });
  });

  it('participant d’une autre session refusé ; retrait impossible après une présence', async () => {
    const autre = await sessions.creer(SESSION, acteur);
    const etranger = await participants.inscrire(autre.id, { nom: 'X', prenom: 'Y', dateNaissance: '1990-01-01' }, acteur);
    await expect(relever(etranger.id, [true])).rejects.toThrow(UnprocessableEntityException);
    await participants.retirer(etranger.id, etranger.version, acteur);
    await expect(participants.detail(etranger.id)).rejects.toThrow(NotFoundException);
    const p = await relever((await inscrire()).id, [true]);
    await expect(participants.retirer(p.id, p.version, acteur)).rejects.toThrow(ConflictException);
  });
});

describe('Résultat', () => {
  it('réussite : toutes les présences relevées et assiduité suffisante', async () => {
    let p = await relever((await inscrire()).id, [true, false]);
    expect(p).toMatchObject({ assiduite: { taux: 33 }, obstacle: 'Présence à relever pour 1 journée(s)' });
    await expect(prononcer(p, true)).rejects.toThrow(/à relever/);
    await sessions.relever(journees[2], { presences: [{ participantId: p.id, present: false }] }, acteur);
    await expect(prononcer(p, true)).rejects.toThrow('Assiduité insuffisante : 33 %, minimum 60 %');
    await expect(prononcer(p, false)).rejects.toThrow(/Motif obligatoire/);
    p = await prononcer(p, false, 'Trop d’absences');
    expect(p).toMatchObject({ reussi: false, motif: 'Trop d’absences', obstacle: null });
    await expect(relever(p.id, [false])).rejects.toThrow(/sa présence ne change plus/);
    await relever(p.id, [true]); // valeur identique : sans effet, donc acceptée
  });

  it('annuler, corriger la fiche, puis prononcer de nouveau', async () => {
    let p = await reussite();
    const fiche = { nom: 'Baldé', prenom: 'Aïssata', dateNaissance: '1991-01-01' };
    await expect(participants.modifier(p.id, { ...fiche, version: p.version }, acteur)).rejects.toThrow(/déjà prononcé/);
    p = await participants.annulerResultat(p.id, p.version, acteur);
    expect(p).toMatchObject({ reussi: null, decideLe: null });
    p = await participants.modifier(p.id, { ...fiche, version: p.version }, acteur);
    expect(await prononcer(p, true)).toMatchObject({ nom: 'Baldé', reussi: true });
    await expect(prononcer(p, true)).rejects.toThrow(/entre-temps/);
  });

  it('filtre par résultat ; audit sans identité ni motif', async () => {
    const echec = await prononcer(await inscrire('Kourouma'), false, 'Raison confidentielle');
    await reussite('Barry');
    await inscrire('Camara');
    const noms = async (resultat: 'EN_ATTENTE' | 'REUSSI' | 'NON_REUSSI') =>
      (await participants.lister(sessionId, { ...PAGE, resultat })).data.map((p) => p.nom);
    expect(await noms('EN_ATTENTE')).toEqual(['Camara']);
    expect(await noms('REUSSI')).toEqual(['Barry']);
    expect(await noms('NON_REUSSI')).toEqual(['Kourouma']);
    const audit = await prisma.auditLog.findMany({ where: { entity: ENTITE_PARTICIPANT, entityId: echec.id } });
    expect(audit).toHaveLength(2);
    expect(JSON.stringify(audit)).not.toMatch(/Kourouma|confidentielle/);
  });
});

describe('Certificats', () => {
  it('registre absent : refus clair, rien de demandé', async () => {
    await reussite();
    expect(await sessions.detail(sessionId)).toMatchObject({ registreDisponible: false, certificatsADemander: 1 });
    await expect(certificats.demander(sessionId, acteur)).rejects.toThrow(/CERTIFICATS_CIP/);
    expect(await prisma.documentGenere.count()).toBe(0);
  });

  it('un certificat par réussite, même demandé deux fois en même temps ; échecs et attentes exclus', async () => {
    await creerRegistre();
    const p = await reussite('Barry');
    await reussite('Sow');
    await inscrire();
    await prononcer(await inscrire(), false, 'Abandon');
    const lots = await Promise.all([certificats.demander(sessionId, acteur), certificats.demander(sessionId, acteur)]);
    expect(lots.map((l) => l.demandes).sort()).toEqual([0, 2]);
    const demandes = await prisma.documentGenere.findMany({ orderBy: { sequence: 'asc' } });
    expect(demandes).toHaveLength(2);
    expect(demandes[0].donnees).toEqual({
      participantId: p.id,
      participant: { nom: 'Barry', prenom: 'Mariama', dateNaissance: '1990-05-14' },
      programme: { intitule: SESSION.intitule, dateDebut: SESSION.dateDebut, dateFin: SESSION.dateFin },
      dateDecision: p.decideLe!.toISOString().slice(0, 10),
    });
    expect(await prisma.outboxEvent.count({ where: { eventType: 'DocumentGenerationDemandee' } })).toBe(2);
    expect((await participants.detail(p.id)).certificat).toMatchObject({ numero: demandes[0].numero, statut: 'DEMANDE' });
  });

  it('résultat bloqué par un certificat en vigueur ; révoqué, il s’annule ou se remplace', async () => {
    await creerRegistre();
    const p = await reussite();
    await certificats.demander(sessionId, acteur);
    await expect(participants.annulerResultat(p.id, p.version, acteur)).rejects.toThrow(/est en vigueur/);
    const { certificat } = await participants.detail(p.id);
    await prisma.$transaction((tx) =>
      documents.revoquer(tx, { documentId: certificat!.documentId, motif: 'Erreur de nom', acteurId: acteur }),
    );
    expect(await sessions.detail(sessionId)).toMatchObject({ certificatsADemander: 1 });
    expect(await certificats.demander(sessionId, acteur)).toEqual({ demandes: 1, restants: 0 });
    const nouveau = (await participants.detail(p.id)).certificat!;
    expect(nouveau.numero).not.toBe(certificat!.numero);
    expect(nouveau.revoqueLe).toBeNull();
  });

  it('lots de 50, le reste au rappel', async () => {
    await creerRegistre();
    await prisma.participantCertification.createMany({
      data: Array.from({ length: 52 }, (_, i) => ({
        sessionId,
        nom: `Nom ${i}`,
        prenom: 'P',
        dateNaissance: new Date('1990-01-01'),
        cle: `cle-${i}`,
        reussi: true,
        decideLe: new Date(),
      })),
    });
    expect(await certificats.demander(sessionId, acteur)).toEqual({ demandes: 50, restants: 2 });
    expect(await certificats.demander(sessionId, acteur)).toEqual({ demandes: 2, restants: 0 });
  });

  it('PDF lisible par la gestion et la direction seulement', async () => {
    let regle: RegleLectureDocument = () => false;
    const espion = { enregistrerRegleLecture: (_m: string, r: RegleLectureDocument) => (regle = r) };
    new CertificatsService(prisma as never, espion as never, lireConfigCertifications({})).onModuleInit();
    const lire = (role: string) => regle({ roles: [role] } as never, {} as never);
    expect(['DIRECTEUR_INNOVATION', 'DIRECTEUR_GENERAL', 'ADMIN', 'ETUDIANT'].map(lire)).toEqual([true, true, false, false]);
  });

  it('la base refuse un résultat sans date et un échec sans motif', async () => {
    const { id } = await inscrire();
    const maj = (data: object) => prisma.participantCertification.update({ where: { id }, data });
    await expect(maj({ reussi: true })).rejects.toThrow();
    await expect(maj({ reussi: false, decideLe: new Date() })).rejects.toThrow();
    await expect(maj({ reussi: true, decideLe: new Date(), motif: 'x' })).rejects.toThrow();
  });
});
