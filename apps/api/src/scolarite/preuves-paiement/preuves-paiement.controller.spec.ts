import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { AnnulerPreuvePaiementDto, ConstaterPreuvePaiementDto } from './dto/preuves-paiement.dto';
import { PreuvesPaiementController } from './preuves-paiement.controller';
import type { PreuvesPaiementService } from './preuves-paiement.service';

const reflector = new Reflector();
const roles = (cible: object) => reflector.get<string[]>(ROLES_KEY, cible as never);
const methode = (cible: object) => Reflect.getMetadata(METHOD_METADATA, cible) as RequestMethod;
const chemin = (cible: object) => Reflect.getMetadata(PATH_METADATA, cible) as string;

describe('PreuvesPaiementController (S-01b) — RBAC et routes', () => {
  const proto = PreuvesPaiementController.prototype;

  it('lecture : SCOLARITE et ADMIN ; saisie et annulation : SCOLARITE seule', () => {
    expect(chemin(PreuvesPaiementController)).toBe('dossiers-inscription/:dossierId/preuves-paiement');
    expect(roles(PreuvesPaiementController)).toEqual(['SCOLARITE', 'ADMIN']);
    expect(roles(proto.lister)).toBeUndefined();
    expect(methode(proto.lister)).toBe(RequestMethod.GET);
    expect(roles(proto.constater)).toEqual(['SCOLARITE']);
    expect(methode(proto.constater)).toBe(RequestMethod.POST);
    expect(roles(proto.annuler)).toEqual(['SCOLARITE']);
    expect(chemin(proto.annuler)).toBe(':preuveId/annulation');
    expect(methode(proto.annuler)).toBe(RequestMethod.POST);
  });

  it('délégation au service, acteur issu du jeton', async () => {
    const service = {
      constater: jest.fn().mockResolvedValue({}),
      annuler: jest.fn().mockResolvedValue({}),
      lister: jest.fn().mockResolvedValue({}),
    };
    const controleur = new PreuvesPaiementController(service as unknown as PreuvesPaiementService);
    const dto = { referenceRecu: 'R1', datePaiement: '2026-10-05' };
    await controleur.constater('d-1', dto, 'u-1');
    await controleur.annuler('d-1', 'p-1', { motif: 'Motif suffisant' }, 'u-1');
    await controleur.lister('d-1', { page: 1, limit: 20 }, 'u-1');
    expect(service.constater).toHaveBeenCalledWith('d-1', dto, 'u-1');
    expect(service.annuler).toHaveBeenCalledWith('d-1', 'p-1', { motif: 'Motif suffisant' }, 'u-1');
    expect(service.lister).toHaveBeenCalledWith('d-1', { page: 1, limit: 20 }, 'u-1');
  });
});

describe('DTO des preuves de paiement', () => {
  const erreurs = async (cls: new () => object, brut: unknown) =>
    (await validate(plainToInstance(cls, brut) as object)).map((e) => e.property);

  it('référence normalisée (espaces retirés, majuscules), date AAAA-MM-JJ, montant entier positif', async () => {
    const dto = plainToInstance(ConstaterPreuvePaiementDto, {
      referenceRecu: ' psg 2026-000123 ',
      datePaiement: '2026-10-05',
      montant: '250000',
    });
    expect(await validate(dto)).toHaveLength(0);
    expect(dto.referenceRecu).toBe('PSG2026-000123');
    expect(dto.montant).toBe(250000);
  });

  it('refuse référence trop courte ou à caractères spéciaux, date invalide, montant nul ou décimal', async () => {
    expect(
      await erreurs(ConstaterPreuvePaiementDto, { referenceRecu: 'ab', datePaiement: '2026-10-05' }),
    ).toEqual(['referenceRecu']);
    expect(
      await erreurs(ConstaterPreuvePaiementDto, { referenceRecu: 'REÇU#1', datePaiement: '05/10/2026' }),
    ).toEqual(['referenceRecu', 'datePaiement']);
    expect(
      await erreurs(ConstaterPreuvePaiementDto, {
        referenceRecu: 'R12',
        datePaiement: '2026-02-30',
        montant: 0,
      }),
    ).toEqual(['datePaiement', 'montant']);
    expect(
      await erreurs(ConstaterPreuvePaiementDto, {
        referenceRecu: 'R12',
        datePaiement: '2026-10-05',
        montant: 1.5,
      }),
    ).toEqual(['montant']);
  });

  it('annulation : motif de 10 caractères au moins, espaces retirés', async () => {
    expect(await erreurs(AnnulerPreuvePaiementDto, { motif: '   court   ' })).toEqual(['motif']);
    expect(await erreurs(AnnulerPreuvePaiementDto, { motif: 'Reçu mal saisi' })).toEqual([]);
  });
});
