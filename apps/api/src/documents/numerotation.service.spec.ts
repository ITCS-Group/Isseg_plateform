import { ConflictException, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { anneeCivile, formaterNumero } from './numerotation';
import { NumerotationService } from './numerotation.service';

describe('formaterNumero / anneeCivile', () => {
  it('<préfixe>-<année>-<séquence complétée>', () => {
    expect(formaterNumero('RN', 2026, 42, 5)).toBe('RN-2026-00042');
    expect(formaterNumero('ATT-INS', 2027, 1, 3)).toBe('ATT-INS-2027-001');
  });

  it('ne tronque jamais une séquence qui dépasse le nombre de chiffres', () => {
    expect(formaterNumero('RN', 2026, 123456, 5)).toBe('RN-2026-123456');
  });

  it('refuse une séquence nulle, négative ou non entière', () => {
    expect(() => formaterNumero('RN', 2026, 0, 5)).toThrow();
    expect(() => formaterNumero('RN', 2026, -1, 5)).toThrow();
    expect(() => formaterNumero('RN', 2026, 1.5, 5)).toThrow();
  });

  it('année civile UTC (heure de Conakry) : bascule au 1er janvier 00:00', () => {
    expect(anneeCivile(new Date('2026-12-31T23:59:59.999Z'))).toBe(2026);
    expect(anneeCivile(new Date('2027-01-01T00:00:00.000Z'))).toBe(2027);
  });
});

describe('NumerotationService.attribuer', () => {
  function construire(registre: unknown, dernier = 7) {
    const tx = {
      registreNumerotation: { findUnique: jest.fn().mockResolvedValue(registre) },
      $queryRaw: jest.fn().mockResolvedValue([{ dernier }]),
    };
    return { tx, service: new NumerotationService() };
  }

  it('incrémente le compteur (registre, année) dans la transaction de l’appelant', async () => {
    const { tx, service } = construire({ id: 'reg-1', prefixe: 'RN', chiffres: 5, actif: true });

    const numero = await service.attribuer(
      tx as unknown as Prisma.TransactionClient,
      'RELEVE_NOTES',
      new Date('2026-06-01T10:00:00Z'),
    );

    expect(numero).toEqual({ registreId: 'reg-1', annee: 2026, sequence: 7, numero: 'RN-2026-00007' });
    expect(tx.registreNumerotation.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { code: 'RELEVE_NOTES' } }),
    );
    const [morceaux, ...valeurs] = tx.$queryRaw.mock.calls[0] as [TemplateStringsArray, ...unknown[]];
    expect(morceaux.join('?')).toContain('ON CONFLICT ("registreId", "annee")');
    expect(valeurs).toEqual(['reg-1', 2026]);
  });

  it('404 pour un registre inconnu, 409 pour un registre inactif ; aucun incrément', async () => {
    const inconnu = construire(null);
    await expect(
      inconnu.service.attribuer(inconnu.tx as unknown as Prisma.TransactionClient, 'X', new Date()),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(inconnu.tx.$queryRaw).not.toHaveBeenCalled();

    const inactif = construire({ id: 'reg-1', prefixe: 'RN', chiffres: 5, actif: false });
    await expect(
      inactif.service.attribuer(inactif.tx as unknown as Prisma.TransactionClient, 'RN', new Date()),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(inactif.tx.$queryRaw).not.toHaveBeenCalled();
  });
});
