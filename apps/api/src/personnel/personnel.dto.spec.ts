import { StatutEmploi } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreatePersonnelDto } from './dto/create-personnel.dto';
import { ListPersonnelQueryDto } from './dto/list-personnel-query.dto';
import { UpdatePersonnelDto } from './dto/update-personnel.dto';

/**
 * Validation des DTO du personnel, avec les mêmes options de transformation
 * que le `ValidationPipe` global (main.ts).
 */
async function valider<T extends object>(cls: new () => T, plain: Record<string, unknown>) {
  const instance = plainToInstance(cls, plain, { enableImplicitConversion: true });
  const erreurs = await validate(instance, { whitelist: true, forbidNonWhitelisted: true });
  return { instance, champsEnErreur: erreurs.map((e) => e.property) };
}

const DEPARTEMENT_ID = '11111111-1111-4111-8111-111111111111';

const CREATION_VALIDE = {
  utilisateurId: '22222222-2222-4222-8222-222222222222',
  matricule: 'PERS-2026-001',
  poste: 'Enseignant-chercheur',
  statutEmploi: 'FONCTIONNAIRE',
  dateEmbauche: '2020-09-01',
};

describe('DTO du personnel', () => {
  describe('ListPersonnelQueryDto', () => {
    it.each([
      ['true', true],
      ['false', false],
    ] as const)('actif="%s" devient %s (lecture de la valeur brute)', async (brut, attendu) => {
      const { instance, champsEnErreur } = await valider(ListPersonnelQueryDto, { actif: brut });

      expect(champsEnErreur).toEqual([]);
      expect(instance.actif).toBe(attendu);
    });

    it('actif non booléen refusé', async () => {
      const { champsEnErreur } = await valider(ListPersonnelQueryDto, { actif: 'oui' });

      expect(champsEnErreur).toContain('actif');
    });

    it('absents : aucun filtre, pagination par défaut', async () => {
      const { instance, champsEnErreur } = await valider(ListPersonnelQueryDto, {});

      expect(champsEnErreur).toEqual([]);
      expect(instance.actif).toBeUndefined();
      expect(instance.page).toBe(1);
      expect(instance.limit).toBe(20);
    });

    it('pagination : page et limite converties, limite plafonnée à 100', async () => {
      const ok = await valider(ListPersonnelQueryDto, { page: '2', limit: '50' });
      expect(ok.champsEnErreur).toEqual([]);
      expect(ok.instance.page).toBe(2);
      expect(ok.instance.limit).toBe(50);

      expect((await valider(ListPersonnelQueryDto, { limit: '101' })).champsEnErreur).toContain(
        'limit',
      );
    });

    it('statut : inconnu refusé, connu accepté', async () => {
      expect(
        (await valider(ListPersonnelQueryDto, { statutEmploi: 'STAGIAIRE' })).champsEnErreur,
      ).toContain('statutEmploi');
      expect(
        (await valider(ListPersonnelQueryDto, { statutEmploi: 'VACATAIRE' })).champsEnErreur,
      ).toEqual([]);
    });

    it('département : UUID exigé', async () => {
      expect(
        (await valider(ListPersonnelQueryDto, { departementId: 'dep-1' })).champsEnErreur,
      ).toContain('departementId');
      expect(
        (await valider(ListPersonnelQueryDto, { departementId: DEPARTEMENT_ID })).champsEnErreur,
      ).toEqual([]);
    });

    it('recherche q limitée à 100 caractères', async () => {
      expect(
        (await valider(ListPersonnelQueryDto, { q: 'x'.repeat(101) })).champsEnErreur,
      ).toContain('q');
    });
  });

  describe('CreatePersonnelDto', () => {
    it('création minimale valide (sans département)', async () => {
      const { instance, champsEnErreur } = await valider(CreatePersonnelDto, CREATION_VALIDE);

      expect(champsEnErreur).toEqual([]);
      expect(instance.statutEmploi).toBe(StatutEmploi.FONCTIONNAIRE);
    });

    it('salaire refusé (whitelist) : ce module ne le gère pas', async () => {
      const { champsEnErreur } = await valider(CreatePersonnelDto, {
        ...CREATION_VALIDE,
        salaire: 1500000,
      });

      expect(champsEnErreur).toContain('salaire');
    });

    it('actif refusé à la création (toujours créée active)', async () => {
      const { champsEnErreur } = await valider(CreatePersonnelDto, {
        ...CREATION_VALIDE,
        actif: false,
      });

      expect(champsEnErreur).toContain('actif');
    });

    it.each(['utilisateurId', 'matricule', 'poste', 'statutEmploi', 'dateEmbauche'])(
      '%s obligatoire',
      async (champ) => {
        const plain: Record<string, unknown> = { ...CREATION_VALIDE };
        delete plain[champ];

        expect((await valider(CreatePersonnelDto, plain)).champsEnErreur).toContain(champ);
      },
    );

    it.each([
      ['utilisateurId', 'pas-un-uuid'],
      ['matricule', 'PERS 001'],
      ['matricule', 'x'.repeat(31)],
      ['poste', ''],
      ['statutEmploi', 'STAGIAIRE'],
      ['dateEmbauche', '01/09/2020'],
      ['departementId', 'dep-1'],
    ])('%s invalide (%p) refusé', async (champ, valeur) => {
      const { champsEnErreur } = await valider(CreatePersonnelDto, {
        ...CREATION_VALIDE,
        [champ]: valeur,
      });

      expect(champsEnErreur).toContain(champ);
    });
  });

  describe('UpdatePersonnelDto', () => {
    it('corps vide accepté (aucune modification)', async () => {
      expect((await valider(UpdatePersonnelDto, {})).champsEnErreur).toEqual([]);
    });

    it('désactivation par actif=false acceptée', async () => {
      const { instance, champsEnErreur } = await valider(UpdatePersonnelDto, { actif: false });

      expect(champsEnErreur).toEqual([]);
      expect(instance.actif).toBe(false);
    });

    it('departementId null accepté (détachement du département)', async () => {
      const { instance, champsEnErreur } = await valider(UpdatePersonnelDto, {
        departementId: null,
      });

      expect(champsEnErreur).toEqual([]);
      expect(instance.departementId).toBeNull();
    });

    it.each(['matricule', 'poste', 'statutEmploi', 'dateEmbauche', 'actif'])(
      '%s à null refusé (colonne non nulle)',
      async (champ) => {
        expect((await valider(UpdatePersonnelDto, { [champ]: null })).champsEnErreur).toContain(
          champ,
        );
      },
    );

    it.each(['salaire', 'utilisateurId'])('%s refusé (whitelist)', async (champ) => {
      const valeur = champ === 'salaire' ? 1500000 : '22222222-2222-4222-8222-222222222222';

      expect((await valider(UpdatePersonnelDto, { [champ]: valeur })).champsEnErreur).toContain(
        champ,
      );
    });
  });
});
