import { EtapeCircuitNotes, SessionNotes } from '@prisma/client';
import type { PerimetreService } from '../../academic/perimetre/perimetre.service';
import type { LotContexte } from '../lot-notes/decideurs-circuit-notes.service';
import { lireConfigCorrectionNotes } from './correction-notes.config';
import { HabilitationsCorrectionNotesService } from './habilitations-correction-notes.service';

const TITULAIRE = 'user-titulaire';
const FILIERE = 'fil-1';

function makeLot(): LotContexte {
  return {
    id: 'lot-1',
    etapeCourante: EtapeCircuitNotes.PUBLIE,
    version: 7,
    coursClasseId: 'cc-1',
    anneeId: 'annee-1',
    session: SessionNotes.NORMALE,
    coursClasse: {
      cours: {
        codeCours: 'SEDU-101',
        titre: 'Psychologie',
        enseignant: { personnel: { userId: TITULAIRE } },
      },
      classe: {
        libelle: 'L1 A',
        filiere: { id: FILIERE, departementId: 'dep-1', section: { id: 'sec-1', departementId: 'dep-1' } },
      },
    },
    anneeUniversitaire: { libelle: '2026-2027' },
  };
}

function makeService(env: Record<string, string> = {}, filieresParRole: Record<string, string[]> = {}) {
  const perimetres = {
    pour: jest.fn((user: { roles: string[] }) =>
      Promise.resolve({
        departementIds: [],
        sectionIds: [],
        filiereIds: filieresParRole[user.roles[0]] ?? [],
      }),
    ),
  };
  const service = new HabilitationsCorrectionNotesService(
    perimetres as unknown as PerimetreService,
    lireConfigCorrectionNotes(env),
  );
  return { service, perimetres };
}

describe('HabilitationsCorrectionNotesService (N-06)', () => {
  describe('habilitationDemande', () => {
    it('le titulaire du cours peut demander (ENSEIGNANT)', async () => {
      const { service } = makeService();
      await expect(
        service.habilitationDemande({ id: TITULAIRE, roles: ['ENSEIGNANT'] }, makeLot()),
      ).resolves.toEqual({ habilite: true, role: 'ENSEIGNANT' });
    });

    it('un autre enseignant ne peut pas demander', async () => {
      const { service } = makeService();
      const resultat = await service.habilitationDemande({ id: 'autre', roles: ['ENSEIGNANT'] }, makeLot());
      expect(resultat.habilite).toBe(false);
    });

    it('chef de section : seulement si la filière du lot est dans son périmètre', async () => {
      const dansPerimetre = makeService({}, { CHEF_SECTION: [FILIERE] }).service;
      const horsPerimetre = makeService({}, { CHEF_SECTION: ['autre-filiere'] }).service;
      const chef = { id: 'chef', roles: ['CHEF_SECTION'] };
      await expect(dansPerimetre.habilitationDemande(chef, makeLot())).resolves.toEqual({
        habilite: true,
        role: 'CHEF_SECTION',
      });
      expect((await horsPerimetre.habilitationDemande(chef, makeLot())).habilite).toBe(false);
    });

    it('ADMIN ou DIRECTEUR_GENERAL non configurés : refus (aucun passe-droit)', async () => {
      const { service } = makeService();
      for (const roles of [['ADMIN'], ['DIRECTEUR_GENERAL']]) {
        expect((await service.habilitationDemande({ id: 'x', roles }, makeLot())).habilite).toBe(false);
      }
    });

    it('rôle global ajouté par configuration : tous les lots', async () => {
      const { service } = makeService({ CORRECTION_NOTES_ROLES_DEMANDE: 'DGA_ETUDES' });
      await expect(
        service.habilitationDemande({ id: 'dga', roles: ['DGA_ETUDES'] }, makeLot()),
      ).resolves.toEqual({
        habilite: true,
        role: 'DGA_ETUDES',
      });
    });
  });

  describe('habilitationDecision', () => {
    const DG = { id: 'dg', roles: ['DIRECTEUR_GENERAL'] };

    it('le Directeur général décide une demande d’un autre compte', async () => {
      const { service } = makeService();
      await expect(service.habilitationDecision(DG, makeLot(), 'demandeur')).resolves.toEqual({
        habilite: true,
        role: 'DIRECTEUR_GENERAL',
      });
    });

    it('séparation des rôles : ni sa propre demande, ni les notes de ses propres cours', async () => {
      const { service } = makeService();
      const propre = await service.habilitationDecision(DG, makeLot(), DG.id);
      const titulaire = await service.habilitationDecision(
        { id: TITULAIRE, roles: ['DIRECTEUR_GENERAL'] },
        makeLot(),
        'demandeur',
      );
      expect(propre).toEqual({ habilite: false, raison: expect.stringContaining('propre demande') });
      expect(titulaire).toEqual({ habilite: false, raison: expect.stringContaining('titulaire') });
    });

    it('rôle sans habilitation de décision (ADMIN, DGA_ETUDES) : refus', async () => {
      const { service } = makeService();
      for (const roles of [['ADMIN'], ['DGA_ETUDES'], ['CHEF_SECTION']]) {
        expect(
          (await service.habilitationDecision({ id: 'x', roles }, makeLot(), 'demandeur')).habilite,
        ).toBe(false);
      }
    });
  });

  describe('destinatairesDecision', () => {
    it('comptes actifs d’un rôle de décision, hors demandeur et titulaire, bornés', async () => {
      const { service } = makeService();
      const client = { utilisateur: { findMany: jest.fn().mockResolvedValue([{ id: 'dg-1' }]) } };

      await expect(service.destinatairesDecision(client as never, makeLot(), 'demandeur')).resolves.toEqual([
        'dg-1',
      ]);
      expect(client.utilisateur.findMany).toHaveBeenCalledWith({
        where: {
          estActif: true,
          id: { notIn: ['demandeur', TITULAIRE] },
          roles: { some: { role: { nomRole: { in: ['DIRECTEUR_GENERAL'] } } } },
        },
        select: { id: true },
        orderBy: { id: 'asc' },
        take: 100,
      });
    });
  });
});
