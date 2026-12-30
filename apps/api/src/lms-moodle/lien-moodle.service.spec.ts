import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { OutboxEventStatus, StatutValidation } from '@prisma/client';
import type { ConfigMoodle } from './moodle.config';
import { MOODLE_COURS_SYNC, MOODLE_INSCRIPTION_SYNC } from './moodle-sync.events';
import { filtreEtudiantsActifsDeClasse } from './moodle-sync.service';
import { LienMoodleService } from './lien-moodle.service';

const URL_PUBLIQUE = 'https://moodle.isseg.edu.gn';
const CONFIG_ACTIVE: ConfigMoodle = { actif: true, urlPublique: URL_PUBLIQUE };

function makeCoursClasse(overrides: { statut?: StatutValidation; codeCours?: string } = {}) {
  return {
    id: 'cc-1',
    classeId: 'classe-1',
    cours: {
      codeCours: overrides.codeCours ?? 'SEDU-L3-S1-101',
      statutValidation: overrides.statut ?? StatutValidation.APPROUVE,
      enseignant: { personnel: { userId: 'user-ens' } },
    },
    classe: { codeClasse: 'SEDU-L3-A' },
  };
}

function makePrisma() {
  return {
    coursClasse: { findUnique: jest.fn().mockResolvedValue(makeCoursClasse()) },
    outboxEvent: { findFirst: jest.fn().mockResolvedValue({ id: 'evt-1' }) },
    etudiant: { count: jest.fn().mockResolvedValue(0) },
  };
}

const URL_ATTENDUE = `${URL_PUBLIQUE}/course/view.php?idnumber=cc-1`;

describe('LienMoodleService', () => {
  let prisma: ReturnType<typeof makePrisma>;
  let suivi: { dernierEtat: jest.Mock };
  let service: LienMoodleService;

  beforeEach(() => {
    prisma = makePrisma();
    suivi = { dernierEtat: jest.fn().mockResolvedValue('REUSSI') };
    service = new LienMoodleService(prisma as never, CONFIG_ACTIVE, suivi as never);
  });

  // ── Construction de l'URL ──────────────────────────────────────────────────

  it('URL : course/view.php?idnumber=<id du cours-classe>, stable si la classe est renommée', async () => {
    await expect(service.lien('cc-1', { id: 'admin', roles: ['ADMIN'] })).resolves.toEqual({
      url: URL_ATTENDUE,
    });
  });

  it('URL : indépendante du code du cours et de la classe', async () => {
    prisma.coursClasse.findUnique.mockResolvedValue(makeCoursClasse({ codeCours: 'DID 1&2?#' }));
    const { url } = await service.lien('cc-1', { id: 'admin', roles: ['ADMIN'] });
    expect(url).toBe(URL_ATTENDUE);
  });

  it('lien disponible seulement si la création du cours Moodle est demandée et non en échec', async () => {
    await service.lien('cc-1', { id: 'admin', roles: ['ADMIN'] });
    expect(prisma.outboxEvent.findFirst).toHaveBeenCalledWith({
      where: {
        aggregateId: 'cc-1',
        eventType: MOODLE_COURS_SYNC,
        status: { not: OutboxEventStatus.FAILED },
      },
      select: { id: true },
    });
  });

  // ── Indisponibilité (404) ──────────────────────────────────────────────────

  it('option désactivée → 404, sans aucune requête', async () => {
    service = new LienMoodleService(prisma as never, { actif: false, urlPublique: URL_PUBLIQUE }, suivi as never);
    await expect(service.lien('cc-1', { id: 'admin', roles: ['ADMIN'] })).rejects.toThrow(
      NotFoundException,
    );
    expect(prisma.coursClasse.findUnique).not.toHaveBeenCalled();
  });

  it('cours-classe introuvable → 404', async () => {
    prisma.coursClasse.findUnique.mockResolvedValue(null);
    await expect(service.lien('cc-x', { id: 'admin', roles: ['ADMIN'] })).rejects.toThrow(
      NotFoundException,
    );
  });

  it('cours non approuvé → 404', async () => {
    prisma.coursClasse.findUnique.mockResolvedValue(
      makeCoursClasse({ statut: StatutValidation.EN_ATTENTE }),
    );
    await expect(service.lien('cc-1', { id: 'admin', roles: ['ADMIN'] })).rejects.toThrow(
      NotFoundException,
    );
  });

  it('aucune demande de synchronisation du cours (créé avant l’activation) → 404', async () => {
    prisma.outboxEvent.findFirst.mockResolvedValue(null);
    await expect(service.lien('cc-1', { id: 'admin', roles: ['ADMIN'] })).rejects.toThrow(
      NotFoundException,
    );
  });

  // ── État du cours dans Moodle ──────────────────────────────────────────────

  const ADMIN = { id: 'admin', roles: ['ADMIN'] };

  it('état : suit le cours et l’inscription de son enseignant', async () => {
    await expect(service.etat('cc-1', ADMIN)).resolves.toEqual({ etat: 'DISPONIBLE', url: URL_ATTENDUE });
    expect(suivi.dernierEtat.mock.calls).toEqual([
      ['cc-1', MOODLE_COURS_SYNC],
      ['cc-1', MOODLE_INSCRIPTION_SYNC, { path: ['utilisateurIdnumber'], equals: 'user-ens' }],
    ]);
  });

  it.each([
    ['REUSSI', 'ECHEC', 'ECHEC', null],
    ['EN_COURS', 'ECHEC', 'ECHEC', null],
    ['REUSSI', 'EN_COURS', 'EN_COURS', null],
    [null, null, 'NON_DEMANDE', null],
    ['REUSSI', null, 'NON_DEMANDE', null],
    ['REUSSI', 'INDETERMINE', 'INDETERMINE', URL_ATTENDUE],
  ])('état : cours %s et inscription %s → %s', async (cours, inscription, etat, url) => {
    suivi.dernierEtat.mockResolvedValueOnce(cours).mockResolvedValueOnce(inscription);
    await expect(service.etat('cc-1', ADMIN)).resolves.toEqual({ etat, url });
  });

  it('état : cours non approuvé, sans lire les envois', async () => {
    prisma.coursClasse.findUnique.mockResolvedValue(makeCoursClasse({ statut: StatutValidation.EN_ATTENTE }));
    await expect(service.etat('cc-1', ADMIN)).resolves.toEqual({ etat: 'COURS_NON_APPROUVE', url: null });
    expect(suivi.dernierEtat).not.toHaveBeenCalled();
  });

  it('état : plateforme non reliée à Moodle → INACTIF, accès contrôlé quand même', async () => {
    service = new LienMoodleService(prisma as never, { actif: false, urlPublique: null }, suivi as never);
    await expect(service.etat('cc-1', ADMIN)).resolves.toEqual({ etat: 'INACTIF', url: null });
    await expect(service.etat('cc-1', { id: 'autre', roles: ['ENSEIGNANT'] })).rejects.toThrow(ForbiddenException);
  });

  it('état : cours-classe introuvable → 404', async () => {
    prisma.coursClasse.findUnique.mockResolvedValue(null);
    await expect(service.etat('cc-x', ADMIN)).rejects.toThrow(NotFoundException);
  });

  // ── Accès ──────────────────────────────────────────────────────────────────

  it.each(['ADMIN', 'DGA_ETUDES', 'CHEF_DEPARTEMENT'])(
    'rôle pédagogique de lecture %s : accès sans autre contrôle',
    async (role) => {
      await expect(service.lien('cc-1', { id: 'x', roles: [role] })).resolves.toEqual({
        url: URL_ATTENDUE,
      });
      expect(prisma.etudiant.count).not.toHaveBeenCalled();
    },
  );

  it('enseignant du cours : accès', async () => {
    await expect(service.lien('cc-1', { id: 'user-ens', roles: ['ENSEIGNANT'] })).resolves.toEqual({
      url: URL_ATTENDUE,
    });
  });

  it('autre enseignant : 403', async () => {
    await expect(service.lien('cc-1', { id: 'user-autre', roles: ['ENSEIGNANT'] })).rejects.toThrow(
      ForbiddenException,
    );
  });

  it('étudiant actif dans la classe : accès (même définition que les inscriptions Moodle)', async () => {
    prisma.etudiant.count.mockResolvedValue(1);
    await expect(service.lien('cc-1', { id: 'user-etu', roles: ['ETUDIANT'] })).resolves.toEqual({
      url: URL_ATTENDUE,
    });
    expect(prisma.etudiant.count).toHaveBeenCalledWith({
      where: { AND: [{ userId: 'user-etu' }, filtreEtudiantsActifsDeClasse('classe-1')] },
    });
  });

  it('étudiant d’une autre classe : 403, avant tout contrôle de disponibilité', async () => {
    await expect(service.lien('cc-1', { id: 'user-etu', roles: ['ETUDIANT'] })).rejects.toThrow(
      ForbiddenException,
    );
    expect(prisma.outboxEvent.findFirst).not.toHaveBeenCalled();
  });
});
