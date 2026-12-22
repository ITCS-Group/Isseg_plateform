import { TypeLocal } from '@prisma/client';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateLocalDto } from './dto/create-local.dto';
import { ListLocalQueryDto } from './dto/list-local-query.dto';
import { UpdateLocalDto } from './dto/update-local.dto';

/**
 * Validation des DTO des locaux, avec les mêmes options de transformation que
 * le `ValidationPipe` global (main.ts).
 */
async function valider<T extends object>(cls: new () => T, plain: Record<string, unknown>) {
  const instance = plainToInstance(cls, plain, { enableImplicitConversion: true });
  const erreurs = await validate(instance, { whitelist: true, forbidNonWhitelisted: true });
  return { instance, champsEnErreur: erreurs.map((e) => e.property) };
}

const CREATION_VALIDE = {
  code: 'B1-S101',
  batiment: 'Bâtiment B1',
  libelle: 'Salle 101',
  type: 'SALLE_COURS',
};

describe('DTO des locaux', () => {
  describe('ListLocalQueryDto — filtres booléens lus sur la valeur brute', () => {
    it.each([
      ['actif', 'true', true],
      ['actif', 'false', false],
      ['enChantier', 'true', true],
      ['enChantier', 'false', false],
    ] as const)('%s="%s" devient %s', async (champ, brut, attendu) => {
      const { instance, champsEnErreur } = await valider(ListLocalQueryDto, { [champ]: brut });

      expect(champsEnErreur).toEqual([]);
      expect(instance[champ]).toBe(attendu);
    });

    it.each(['actif', 'enChantier'])('%s : valeur non booléenne refusée', async (champ) => {
      const { champsEnErreur } = await valider(ListLocalQueryDto, { [champ]: 'oui' });

      expect(champsEnErreur).toContain(champ);
    });

    it('absents : aucun filtre, pagination par défaut', async () => {
      const { instance, champsEnErreur } = await valider(ListLocalQueryDto, {});

      expect(champsEnErreur).toEqual([]);
      expect(instance.actif).toBeUndefined();
      expect(instance.enChantier).toBeUndefined();
      expect(instance.page).toBe(1);
      expect(instance.limit).toBe(20);
    });

    it('type inconnu refusé, type connu accepté', async () => {
      expect((await valider(ListLocalQueryDto, { type: 'CUISINE' })).champsEnErreur).toContain(
        'type',
      );
      expect((await valider(ListLocalQueryDto, { type: 'LABORATOIRE' })).champsEnErreur).toEqual(
        [],
      );
    });

    it('pagination : page et limite converties, limite plafonnée à 100', async () => {
      const ok = await valider(ListLocalQueryDto, { page: '2', limit: '50' });
      expect(ok.champsEnErreur).toEqual([]);
      expect(ok.instance.page).toBe(2);
      expect(ok.instance.limit).toBe(50);

      expect((await valider(ListLocalQueryDto, { limit: '101' })).champsEnErreur).toContain('limit');
    });
  });

  describe('CreateLocalDto', () => {
    it('création minimale valide', async () => {
      const { instance, champsEnErreur } = await valider(CreateLocalDto, CREATION_VALIDE);

      expect(champsEnErreur).toEqual([]);
      expect(instance.type).toBe(TypeLocal.SALLE_COURS);
    });

    it('actif n\'est pas accepté à la création (whitelist)', async () => {
      const { champsEnErreur } = await valider(CreateLocalDto, { ...CREATION_VALIDE, actif: false });

      expect(champsEnErreur).toContain('actif');
    });

    it.each(['b1-s101', 'B1 S101', '-B1'])('code « %s » refusé (format)', async (code) => {
      const { champsEnErreur } = await valider(CreateLocalDto, { ...CREATION_VALIDE, code });

      expect(champsEnErreur).toContain('code');
    });

    it.each([
      [-1, false],
      [1.5, false],
      [0, true],
      [10_000, true],
      [10_001, false],
    ])('capacité %s : acceptée = %s', async (capacite, acceptee) => {
      const { champsEnErreur } = await valider(CreateLocalDto, { ...CREATION_VALIDE, capacite });

      expect(champsEnErreur.includes('capacite')).toBe(!acceptee);
    });
  });

  describe('UpdateLocalDto', () => {
    it.each(['code', 'batiment', 'libelle', 'type', 'enChantier', 'actif'])(
      'null explicite refusé sur une colonne non nulle (%s)',
      async (champ) => {
        const { champsEnErreur } = await valider(UpdateLocalDto, { [champ]: null });

        expect(champsEnErreur).toContain(champ);
      },
    );

    it('null accepté sur capacite, pour l\'effacer', async () => {
      const { instance, champsEnErreur } = await valider(UpdateLocalDto, { capacite: null });

      expect(champsEnErreur).toEqual([]);
      expect(instance.capacite).toBeNull();
    });

    it('désactivation : { actif: false } valide', async () => {
      const { instance, champsEnErreur } = await valider(UpdateLocalDto, { actif: false });

      expect(champsEnErreur).toEqual([]);
      expect(instance.actif).toBe(false);
    });

    it('capacité négative refusée', async () => {
      const { champsEnErreur } = await valider(UpdateLocalDto, { capacite: -5 });

      expect(champsEnErreur).toContain('capacite');
    });
  });
});
