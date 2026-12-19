import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ListAnneeUniversitaireQueryDto } from './annees-universitaires/dto/list-annee-universitaire-query.dto';
import { CreateAnneeUniversitaireDto } from './annees-universitaires/dto/create-annee-universitaire.dto';
import { UpdateClasseDto } from './classes/dto/update-classe.dto';
import { UpdateDepartementDto } from './departements/dto/update-departement.dto';
import { UpdateFiliereDto } from './filieres/dto/update-filiere.dto';

/**
 * Validation des DTO des référentiels, avec les mêmes options de
 * transformation que le `ValidationPipe` global (main.ts).
 */
async function valider<T extends object>(cls: new () => T, plain: Record<string, unknown>) {
  const instance = plainToInstance(cls, plain, { enableImplicitConversion: true });
  const erreurs = await validate(instance, { whitelist: true, forbidNonWhitelisted: true });
  return { instance, champsEnErreur: erreurs.map((e) => e.property) };
}

describe('DTO des référentiels académiques', () => {
  describe('ListAnneeUniversitaireQueryDto.estActive', () => {
    it.each([
      ['true', true],
      ['false', false],
    ])('la chaîne de requête "%s" devient %s', async (brut, attendu) => {
      const { instance, champsEnErreur } = await valider(ListAnneeUniversitaireQueryDto, {
        estActive: brut,
      });

      expect(champsEnErreur).toEqual([]);
      expect(instance.estActive).toBe(attendu);
    });

    it('une valeur non booléenne est refusée', async () => {
      const { champsEnErreur } = await valider(ListAnneeUniversitaireQueryDto, { estActive: 'oui' });

      expect(champsEnErreur).toContain('estActive');
    });

    it('absent : aucun filtre', async () => {
      const { instance, champsEnErreur } = await valider(ListAnneeUniversitaireQueryDto, {});

      expect(champsEnErreur).toEqual([]);
      expect(instance.estActive).toBeUndefined();
    });
  });

  describe('null explicite en mise à jour', () => {
    it('refusé sur une colonne non nulle (classe.niveau)', async () => {
      const { champsEnErreur } = await valider(UpdateClasseDto, { niveau: null });

      expect(champsEnErreur).toContain('niveau');
    });

    it('refusé sur une colonne non nulle (departement.nom)', async () => {
      const { champsEnErreur } = await valider(UpdateDepartementDto, { nom: null });

      expect(champsEnErreur).toContain('nom');
    });

    it('accepté pour détacher une filière de son département', async () => {
      const { champsEnErreur } = await valider(UpdateFiliereDto, { departementId: null });

      expect(champsEnErreur).toEqual([]);
    });

    it('accepté pour retirer le directeur d\'un département', async () => {
      const { champsEnErreur } = await valider(UpdateDepartementDto, { directeurId: null });

      expect(champsEnErreur).toEqual([]);
    });
  });

  describe('CreateAnneeUniversitaireDto', () => {
    it('estActive n\'est pas accepté à la création (whitelist)', async () => {
      const { champsEnErreur } = await valider(CreateAnneeUniversitaireDto, {
        libelle: '2026-2027',
        dateDebut: '2026-10-01',
        dateFin: '2027-07-31',
        estActive: true,
      });

      expect(champsEnErreur).toEqual(['estActive']);
    });

    it('date non ISO refusée', async () => {
      const { champsEnErreur } = await valider(CreateAnneeUniversitaireDto, {
        libelle: '2026-2027',
        dateDebut: '01/10/2026',
        dateFin: '2027-07-31',
      });

      expect(champsEnErreur).toContain('dateDebut');
    });
  });
});
