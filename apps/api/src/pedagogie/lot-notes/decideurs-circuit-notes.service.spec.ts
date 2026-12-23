import { EtapeCircuitNotes, SessionNotes } from '@prisma/client';
import type { PerimetreService } from '../../academic/perimetre/perimetre.service';
import { lireConfigCircuitNotes } from './circuit-notes.config';
import { DecideursCircuitNotesService, type LotContexte } from './decideurs-circuit-notes.service';

const TITULAIRE = 'user-titulaire';
const FILIERE = 'fil-1';
const DEPARTEMENT = 'dep-1';
const SECTION = 'sec-1';

function makeLot(overrides: Partial<LotContexte> = {}, filiere?: Partial<LotContexte['coursClasse']['classe']['filiere']>): LotContexte {
  return {
    id: 'lot-1',
    etapeCourante: EtapeCircuitNotes.SECTION,
    version: 3,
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
        filiere: {
          id: FILIERE,
          departementId: DEPARTEMENT,
          section: { id: SECTION, departementId: DEPARTEMENT },
          ...filiere,
        },
      },
    },
    anneeUniversitaire: { libelle: '2026-2027' },
    ...overrides,
  };
}

/** Périmètre par rôle : `filieresParRole[role]` (aucune filière par défaut). */
function makePerimetres(filieresParRole: Record<string, string[]> = {}) {
  return {
    pour: jest.fn((user: { roles: string[] }) =>
      Promise.resolve({
        departementIds: [],
        sectionIds: [],
        filiereIds: filieresParRole[user.roles[0]] ?? [],
      }),
    ),
  };
}

function makeService(
  options: { env?: Record<string, string>; filieresParRole?: Record<string, string[]> } = {},
) {
  const prisma = { utilisateur: { findMany: jest.fn().mockResolvedValue([{ id: 'u-1' }]) } };
  const perimetres = makePerimetres(options.filieresParRole);
  const service = new DecideursCircuitNotesService(
    prisma as never,
    perimetres as unknown as PerimetreService,
    lireConfigCircuitNotes(options.env ?? {}),
  );
  return { service, prisma, perimetres };
}

describe('DecideursCircuitNotesService (N-03)', () => {
  describe('habilitation', () => {
    it('saisie enseignant : le titulaire est habilité (soumission)', async () => {
      const { service } = makeService();
      await expect(
        service.habilitation({ id: TITULAIRE, roles: ['ENSEIGNANT'] }, makeLot(), 'SAISIE_ENSEIGNANT'),
      ).resolves.toEqual({ habilite: true, role: 'ENSEIGNANT' });
    });

    it('présentation aux étudiants (N-02b) : le titulaire est habilité, un autre enseignant non', async () => {
      const { service } = makeService();
      await expect(
        service.habilitation({ id: TITULAIRE, roles: ['ENSEIGNANT'] }, makeLot(), 'PRESENTATION_ETUDIANTS'),
      ).resolves.toEqual({ habilite: true, role: 'ENSEIGNANT' });
      const autre = await service.habilitation(
        { id: 'autre', roles: ['ENSEIGNANT'] },
        makeLot(),
        'PRESENTATION_ETUDIANTS',
      );
      expect(autre.habilite).toBe(false);
    });

    it('saisie enseignant : un autre enseignant n’est pas habilité', async () => {
      const { service } = makeService();
      const resultat = await service.habilitation(
        { id: 'autre', roles: ['ENSEIGNANT'] },
        makeLot(),
        'SAISIE_ENSEIGNANT',
      );
      expect(resultat.habilite).toBe(false);
    });

    it('section : chef de section dont le périmètre couvre la filière du lot', async () => {
      const { service, perimetres } = makeService({ filieresParRole: { CHEF_SECTION: [FILIERE] } });
      await expect(
        service.habilitation({ id: 'chef', roles: ['CHEF_SECTION'] }, makeLot(), 'SECTION'),
      ).resolves.toEqual({ habilite: true, role: 'CHEF_SECTION' });
      // Périmètre calculé pour CE rôle seulement, sans rôle sans restriction.
      expect(perimetres.pour).toHaveBeenCalledWith({ id: 'chef', roles: ['CHEF_SECTION'] }, []);
    });

    it('section : chef de section hors périmètre → refus', async () => {
      const { service } = makeService({ filieresParRole: { CHEF_SECTION: ['autre-filiere'] } });
      const resultat = await service.habilitation(
        { id: 'chef', roles: ['CHEF_SECTION'] },
        makeLot(),
        'SECTION',
      );
      expect(resultat).toEqual({ habilite: false, raison: expect.stringContaining('périmètre') });
    });

    it('le périmètre d’un autre rôle du compte n’élargit pas celui du rôle habilité', async () => {
      const { service } = makeService({
        filieresParRole: { CHEF_DEPARTEMENT: [FILIERE], CHEF_SECTION: [] },
      });
      const resultat = await service.habilitation(
        { id: 'chef', roles: ['CHEF_SECTION', 'CHEF_DEPARTEMENT'] },
        makeLot(),
        'SECTION',
      );
      expect(resultat.habilite).toBe(false);
    });

    it('rôle sans périmètre (DGA_ETUDES) : habilité sur tous les lots à son étape', async () => {
      const { service } = makeService();
      await expect(
        service.habilitation(
          { id: 'dga', roles: ['DGA_ETUDES'] },
          makeLot({ etapeCourante: 'COMMISSION_PEDAGOGIQUE' }),
          'COMMISSION_PEDAGOGIQUE',
        ),
      ).resolves.toEqual({ habilite: true, role: 'DGA_ETUDES' });
    });

    it('rôle non configuré à l’étape (DGA_ETUDES au Grand Conseil) : refus', async () => {
      const { service } = makeService();
      const resultat = await service.habilitation(
        { id: 'dga', roles: ['DGA_ETUDES'] },
        makeLot(),
        'GRAND_CONSEIL',
      );
      expect(resultat).toEqual({ habilite: false, raison: expect.stringContaining('Grand Conseil') });
    });

    it('ADMIN n’a aucun passe-droit implicite', async () => {
      const { service } = makeService();
      const resultat = await service.habilitation({ id: 'admin', roles: ['ADMIN'] }, makeLot(), 'SECTION');
      expect(resultat.habilite).toBe(false);
    });

    it('ADMIN explicitement configuré à une étape : habilité', async () => {
      const { service } = makeService({ env: { CIRCUIT_NOTES_ROLES_SECTION: 'ADMIN' } });
      await expect(
        service.habilitation({ id: 'admin', roles: ['ADMIN'] }, makeLot(), 'SECTION'),
      ).resolves.toEqual({ habilite: true, role: 'ADMIN' });
    });

    it('séparation des rôles : le titulaire chef de section ne valide pas ses propres notes', async () => {
      const { service, perimetres } = makeService({ filieresParRole: { CHEF_SECTION: [FILIERE] } });
      const resultat = await service.habilitation(
        { id: TITULAIRE, roles: ['ENSEIGNANT', 'CHEF_SECTION'] },
        makeLot(),
        'SECTION',
      );
      expect(resultat).toEqual({ habilite: false, raison: expect.stringContaining('Séparation des rôles') });
      expect(perimetres.pour).not.toHaveBeenCalled();
    });
  });

  describe('destinataires', () => {
    it('section : comptes actifs chefs de la section de la filière, titulaire exclu', async () => {
      const { service, prisma } = makeService();
      await expect(service.destinataires(prisma as never, makeLot(), 'SECTION')).resolves.toEqual(['u-1']);

      const args = prisma.utilisateur.findMany.mock.calls[0][0];
      expect(args.where).toEqual({
        estActif: true,
        AND: [
          {
            OR: [
              {
                roles: { some: { role: { nomRole: 'CHEF_SECTION' } } },
                personnel: { actif: true, sectionsDirigees: { some: { id: SECTION, actif: true } } },
              },
            ],
          },
          { NOT: { id: TITULAIRE } },
        ],
      });
      expect(args.take).toBeGreaterThan(0);
    });

    it('conseil de département : directeur du département (repris de la section si besoin)', async () => {
      const { service, prisma } = makeService();
      const lot = makeLot({}, { departementId: null });
      await service.destinataires(prisma as never, lot, 'CONSEIL_DEPARTEMENT');

      expect(prisma.utilisateur.findMany.mock.calls[0][0].where.AND[0].OR).toEqual([
        {
          roles: { some: { role: { nomRole: 'CHEF_DEPARTEMENT' } } },
          personnel: { actif: true, departementDirige: { id: DEPARTEMENT } },
        },
      ]);
    });

    it('retour à la présentation (N-02b) : le titulaire seul, sans exclusion', async () => {
      const { service, prisma } = makeService();
      await service.destinataires(prisma as never, makeLot(), 'PRESENTATION_ETUDIANTS');

      expect(prisma.utilisateur.findMany.mock.calls[0][0].where).toEqual({
        estActif: true,
        AND: [{ OR: [{ roles: { some: { role: { nomRole: 'ENSEIGNANT' } } }, id: TITULAIRE }] }],
      });
    });

    it('retour à la saisie : le titulaire seul, sans exclusion', async () => {
      const { service, prisma } = makeService();
      await service.destinataires(prisma as never, makeLot(), 'SAISIE_ENSEIGNANT');

      expect(prisma.utilisateur.findMany.mock.calls[0][0].where).toEqual({
        estActif: true,
        AND: [{ OR: [{ roles: { some: { role: { nomRole: 'ENSEIGNANT' } } }, id: TITULAIRE }] }],
      });
    });

    it('rôle sans périmètre (DIRECTEUR_GENERAL) : tous les comptes actifs du rôle', async () => {
      const { service, prisma } = makeService();
      await service.destinataires(prisma as never, makeLot(), 'GRAND_CONSEIL');

      expect(prisma.utilisateur.findMany.mock.calls[0][0].where.AND[0].OR).toEqual([
        { roles: { some: { role: { nomRole: 'DIRECTEUR_GENERAL' } } } },
      ]);
    });

    it('filière sans section : aucun chef de section, aucune requête', async () => {
      const { service, prisma } = makeService();
      const lot = makeLot({}, { section: null });
      await expect(service.destinataires(prisma as never, lot, 'SECTION')).resolves.toEqual([]);
      expect(prisma.utilisateur.findMany).not.toHaveBeenCalled();
    });
  });

  describe('destinatairesDepot (N-04)', () => {
    const aLeRole = (role: string) => ({ roles: { some: { role: { nomRole: role } } } });

    it('département du lot (chef, secrétaires), Scolarité et DGA Études ; comptes actifs, borné', async () => {
      const { service, prisma } = makeService();
      prisma.utilisateur.findMany.mockResolvedValue([{ id: 'a' }, { id: 'b' }]);

      await expect(service.destinatairesDepot(prisma as never, makeLot())).resolves.toEqual(['a', 'b']);
      expect(prisma.utilisateur.findMany).toHaveBeenCalledWith({
        where: {
          estActif: true,
          OR: [
            aLeRole('SCOLARITE'),
            aLeRole('DGA_ETUDES'),
            {
              ...aLeRole('CHEF_DEPARTEMENT'),
              personnel: { actif: true, departementDirige: { id: DEPARTEMENT } },
            },
            { ...aLeRole('SECRETAIRE_DEPARTEMENT'), personnel: { actif: true, departementId: DEPARTEMENT } },
          ],
        },
        select: { id: true },
        orderBy: { id: 'asc' },
        take: 100,
      });
    });

    it('département déduit de la section quand la filière n’en a pas', async () => {
      const { service, prisma } = makeService();
      await service.destinatairesDepot(
        prisma as never,
        makeLot({}, { departementId: null, section: { id: SECTION, departementId: 'dep-section' } }),
      );
      const conditions = prisma.utilisateur.findMany.mock.calls[0][0].where.OR;
      expect(conditions[2].personnel.departementDirige).toEqual({ id: 'dep-section' });
      expect(conditions[3].personnel.departementId).toBe('dep-section');
    });

    it('lot sans département : Scolarité et DGA Études seulement', async () => {
      const { service, prisma } = makeService();
      await service.destinatairesDepot(prisma as never, makeLot({}, { departementId: null, section: null }));
      expect(prisma.utilisateur.findMany.mock.calls[0][0].where.OR).toEqual([
        aLeRole('SCOLARITE'),
        aLeRole('DGA_ETUDES'),
      ]);
    });
  });

  describe('filtreCouvertureEtape (N-05)', () => {
    it('chef de section : lots de son périmètre quelle que soit leur étape, hors ses propres cours', async () => {
      const { service } = makeService({ filieresParRole: { CHEF_SECTION: [FILIERE] } });
      await expect(service.filtreCouvertureEtape({ id: 'chef', roles: ['CHEF_SECTION'] }, 'SECTION')).resolves.toEqual({
        coursClasse: {
          AND: [
            { OR: [{ classe: { filiereId: { in: [FILIERE] } } }] },
            { NOT: { cours: { enseignant: { personnel: { userId: 'chef' } } } } },
          ],
        },
      });
    });

    it('aucun rôle de l’étape, ou rôle à périmètre vide : null', async () => {
      const { service } = makeService();
      await expect(service.filtreCouvertureEtape({ id: 'x', roles: ['SCOLARITE'] }, 'SECTION')).resolves.toBeNull();
      await expect(service.filtreCouvertureEtape({ id: 'x', roles: ['CHEF_SECTION'] }, 'SECTION')).resolves.toBeNull();
    });

    it('rôle global configuré (DGA_ETUDES à la commission) : tous les lots hors ses cours', async () => {
      const { service } = makeService();
      await expect(
        service.filtreCouvertureEtape({ id: 'dga', roles: ['DGA_ETUDES'] }, 'COMMISSION_PEDAGOGIQUE'),
      ).resolves.toEqual({
        coursClasse: { AND: [{ OR: [{}] }, { NOT: { cours: { enseignant: { personnel: { userId: 'dga' } } } } }] },
      });
    });
  });

  describe('filtreADecider', () => {
    it('aucun rôle décideur : null', async () => {
      const { service } = makeService();
      await expect(service.filtreADecider({ id: 'x', roles: ['SCOLARITE'] })).resolves.toBeNull();
    });

    it('chef de section : section et comité de programme, filières de son périmètre, hors ses cours', async () => {
      const { service } = makeService({ filieresParRole: { CHEF_SECTION: [FILIERE] } });
      const filtre = await service.filtreADecider({ id: 'chef', roles: ['CHEF_SECTION'] });

      const couverture = {
        AND: [
          { classe: { filiereId: { in: [FILIERE] } } },
          { NOT: { cours: { enseignant: { personnel: { userId: 'chef' } } } } },
        ],
      };
      expect(filtre).toEqual({
        OR: [
          { etapeCourante: 'SECTION', coursClasse: couverture },
          { etapeCourante: 'COMITE_PROGRAMME', coursClasse: couverture },
        ],
      });
    });

    it('chef de section sans périmètre : null', async () => {
      const { service } = makeService();
      await expect(service.filtreADecider({ id: 'chef', roles: ['CHEF_SECTION'] })).resolves.toBeNull();
    });

    it('enseignant : ses lots en saisie et en présentation aux étudiants (N-02b)', async () => {
      const { service } = makeService();
      const duTitulaire = { cours: { enseignant: { personnel: { userId: TITULAIRE } } } };
      await expect(service.filtreADecider({ id: TITULAIRE, roles: ['ENSEIGNANT'] })).resolves.toEqual({
        OR: [
          { etapeCourante: 'SAISIE_ENSEIGNANT', coursClasse: duTitulaire },
          { etapeCourante: 'PRESENTATION_ETUDIANTS', coursClasse: duTitulaire },
        ],
      });
    });

    it('le périmètre n’est calculé qu’une fois par rôle', async () => {
      const { service, perimetres } = makeService({ filieresParRole: { CHEF_SECTION: [FILIERE] } });
      await service.filtreADecider({ id: 'chef', roles: ['CHEF_SECTION'] });
      expect(perimetres.pour).toHaveBeenCalledTimes(1);
    });
  });

  it('tousLesRolesDecideurs : union sans doublon des rôles configurés', () => {
    const { service } = makeService();
    expect(service.tousLesRolesDecideurs().sort()).toEqual(
      ['CHEF_DEPARTEMENT', 'CHEF_SECTION', 'DGA_ETUDES', 'DIRECTEUR_GENERAL', 'ENSEIGNANT'].sort(),
    );
  });
});
