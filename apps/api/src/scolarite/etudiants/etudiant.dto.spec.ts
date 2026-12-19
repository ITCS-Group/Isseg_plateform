import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateDossierInscriptionDto } from '../registration/dto/create-dossier-inscription.dto';
import { CreateEtudiantDto } from './dto/create-etudiant.dto';
import { INE_MAX_LENGTH } from './dto/etudiant.transforms';
import { ListEtudiantQueryDto } from './dto/list-etudiant-query.dto';
import { UpdateEtudiantDto } from './dto/update-etudiant.dto';

/**
 * Validation des DTO du référentiel étudiant, avec les mêmes options que le
 * `ValidationPipe` global (main.ts).
 */
async function valider<T extends object>(cls: new () => T, plain: Record<string, unknown>) {
  const instance = plainToInstance(cls, plain, { enableImplicitConversion: true });
  const erreurs = await validate(instance, { whitelist: true, forbidNonWhitelisted: true });
  return { instance, champsEnErreur: erreurs.map((e) => e.property) };
}

const CREATION_VALIDE = {
  nom: 'Diallo',
  prenom: 'Fatoumata',
  email: 'f.diallo@etudiant.isseg.edu',
  dateNaissance: '2005-03-14',
};

const UUID = '550e8400-e29b-41d4-a716-446655440000';

describe('DTO du référentiel étudiant', () => {
  describe('CreateEtudiantDto — INE', () => {
    it('absent : accepté (étudiant hors Parcoursup)', async () => {
      const { instance, champsEnErreur } = await valider(CreateEtudiantDto, CREATION_VALIDE);

      expect(champsEnErreur).toEqual([]);
      expect(instance.ine).toBeUndefined();
    });

    it('normalisé : espaces de début et de fin supprimés, casse et contenu conservés', async () => {
      const { instance, champsEnErreur } = await valider(CreateEtudiantDto, {
        ...CREATION_VALIDE,
        ine: '  ab-12 34  ',
      });

      expect(champsEnErreur).toEqual([]);
      expect(instance.ine).toBe('ab-12 34');
    });

    it.each([[''], ['   ']])('vide après nettoyage (%j) : refusé', async (ine) => {
      const { champsEnErreur } = await valider(CreateEtudiantDto, { ...CREATION_VALIDE, ine });

      expect(champsEnErreur).toEqual(['ine']);
    });

    it(`au-delà de ${INE_MAX_LENGTH} caractères : refusé`, async () => {
      const { champsEnErreur } = await valider(CreateEtudiantDto, {
        ...CREATION_VALIDE,
        ine: 'X'.repeat(INE_MAX_LENGTH + 1),
      });

      expect(champsEnErreur).toEqual(['ine']);
    });

    it(`exactement ${INE_MAX_LENGTH} caractères (après nettoyage) : accepté`, async () => {
      const { champsEnErreur } = await valider(CreateEtudiantDto, {
        ...CREATION_VALIDE,
        ine: ` ${'X'.repeat(INE_MAX_LENGTH)} `,
      });

      expect(champsEnErreur).toEqual([]);
    });
  });

  describe('CreateEtudiantDto — autres champs', () => {
    it.each([['14/03/2005'], ['2005-03-14T10:00:00Z'], ['2005-02-30'], ['pas une date']])(
      'date de naissance %j : refusée (date seule AAAA-MM-JJ attendue)',
      async (dateNaissance) => {
        const { champsEnErreur } = await valider(CreateEtudiantDto, {
          ...CREATION_VALIDE,
          dateNaissance,
        });

        expect(champsEnErreur).toContain('dateNaissance');
      },
    );

    it('matricule fourni : refusé (attribué par le workflow, jamais saisi)', async () => {
      const { champsEnErreur } = await valider(CreateEtudiantDto, {
        ...CREATION_VALIDE,
        matriculeUnique: 'ISSEG-2026-0001',
      });

      expect(champsEnErreur).toEqual(['matriculeUnique']);
    });

    it('mot de passe fourni : refusé (compte créé inactif, mot de passe aléatoire)', async () => {
      const { champsEnErreur } = await valider(CreateEtudiantDto, {
        ...CREATION_VALIDE,
        motDePasse: 'MotDePasse123!',
      });

      expect(champsEnErreur).toEqual(['motDePasse']);
    });

    it('e-mail invalide : refusé', async () => {
      const { champsEnErreur } = await valider(CreateEtudiantDto, {
        ...CREATION_VALIDE,
        email: 'pas-un-email',
      });

      expect(champsEnErreur).toEqual(['email']);
    });
  });

  describe('UpdateEtudiantDto', () => {
    it('INE normalisé', async () => {
      const { instance, champsEnErreur } = await valider(UpdateEtudiantDto, { ine: ' INE-42 ' });

      expect(champsEnErreur).toEqual([]);
      expect(instance.ine).toBe('INE-42');
    });

    it('null explicite accepté (effacement), absent laissé indéfini', async () => {
      const { instance, champsEnErreur } = await valider(UpdateEtudiantDto, { ine: null });

      expect(champsEnErreur).toEqual([]);
      expect(instance.ine).toBeNull();
      expect(instance.telephone).toBeUndefined();
    });

    it('INE vide après nettoyage : refusé', async () => {
      const { champsEnErreur } = await valider(UpdateEtudiantDto, { ine: '  ' });

      expect(champsEnErreur).toEqual(['ine']);
    });

    it.each([['dateNaissance'], ['email'], ['matriculeUnique']])(
      'champ %s : refusé (hors périmètre de la modification)',
      async (champ) => {
        const { champsEnErreur } = await valider(UpdateEtudiantDto, { [champ]: 'x' });

        expect(champsEnErreur).toEqual([champ]);
      },
    );
  });

  describe('ListEtudiantQueryDto', () => {
    it('pagination convertie depuis la chaîne de requête, `q` nettoyé', async () => {
      const { instance, champsEnErreur } = await valider(ListEtudiantQueryDto, {
        page: '2',
        limit: '10',
        q: '  diallo ',
      });

      expect(champsEnErreur).toEqual([]);
      expect(instance).toMatchObject({ page: 2, limit: 10, q: 'diallo' });
    });

    it('limite au-delà de 100 : refusée', async () => {
      const { champsEnErreur } = await valider(ListEtudiantQueryDto, { limit: '500' });

      expect(champsEnErreur).toEqual(['limit']);
    });
  });

  describe('CreateDossierInscriptionDto', () => {
    it('pièces nettoyées, liste facultative', async () => {
      const { instance, champsEnErreur } = await valider(CreateDossierInscriptionDto, {
        etudiantId: UUID,
        anneeId: UUID,
        classeId: UUID,
        documentsFournis: ['  Acte de naissance '],
      });

      expect(champsEnErreur).toEqual([]);
      expect(instance.documentsFournis).toEqual(['Acte de naissance']);
    });

    it('pièce vide ou identifiant non UUID : refusés', async () => {
      const { champsEnErreur } = await valider(CreateDossierInscriptionDto, {
        etudiantId: 'pas-un-uuid',
        anneeId: UUID,
        classeId: UUID,
        documentsFournis: ['  '],
      });

      expect(champsEnErreur.sort()).toEqual(['documentsFournis', 'etudiantId']);
    });

    it('statut fourni : refusé (toujours BROUILLON à la création)', async () => {
      const { champsEnErreur } = await valider(CreateDossierInscriptionDto, {
        etudiantId: UUID,
        anneeId: UUID,
        classeId: UUID,
        statutDossier: 'INSCRIT',
      });

      expect(champsEnErreur).toEqual(['statutDossier']);
    });
  });
});
