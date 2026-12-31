import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import type { AuditService } from '../common/audit/audit.service';
import type { PrismaService } from '../database/prisma/prisma.service';
import { CHIFFRES_PAR_DEFAUT, RegistresService } from './registres.service';

function construire() {
  const registre = {
    id: 'reg-1',
    code: 'RELEVE_NOTES',
    libelle: 'Relevés de notes',
    prefixe: 'RN',
    chiffres: 5,
    actif: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  const tx = {
    $executeRaw: jest.fn().mockResolvedValue(1),
    registreNumerotation: {
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn().mockResolvedValue(registre),
      findUnique: jest.fn().mockResolvedValue({ libelle: 'Ancien', actif: true }),
      update: jest.fn().mockResolvedValue({ ...registre, actif: false }),
    },
  };
  const prisma = {
    $transaction: jest.fn((fn: (client: typeof tx) => unknown) => fn(tx)),
    registreNumerotation: {
      findMany: jest.fn().mockResolvedValue([registre]),
      count: jest.fn().mockResolvedValue(1),
    },
  };
  const audit = { record: jest.fn().mockResolvedValue(undefined) };
  const service = new RegistresService(prisma as unknown as PrismaService, audit as unknown as AuditService);
  return { service, prisma, tx, audit };
}

describe('RegistresService', () => {
  it('findAll : paginé, trié par code', async () => {
    const { service, prisma } = construire();
    const page = await service.findAll({ page: 2, limit: 10 });
    expect(prisma.registreNumerotation.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ orderBy: [{ code: 'asc' }], skip: 10, take: 10 }),
    );
    expect(page.meta).toEqual({ total: 1, page: 2, limit: 10, totalPages: 1 });
  });

  it('creer : chiffres par défaut, audit CREATE dans la transaction', async () => {
    const { service, tx, audit } = construire();
    await service.creer({ code: 'RELEVE_NOTES', libelle: ' Relevés ', prefixe: 'RN' }, 'admin-1');
    expect(tx.registreNumerotation.create.mock.calls[0][0].data).toEqual({
      code: 'RELEVE_NOTES',
      libelle: 'Relevés',
      prefixe: 'RN',
      chiffres: CHIFFRES_PAR_DEFAUT,
    });
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ action: 'CREATE', entity: 'RegistreNumerotation', actorId: 'admin-1' }),
    );
  });

  it('creer : préfixe d’un autre registre → 409 qui le nomme, rien créé', async () => {
    const { service, tx, audit } = construire();
    tx.registreNumerotation.findFirst.mockResolvedValueOnce({ code: 'RELEVE_NOTES' });
    const creation = service.creer({ code: 'AUTRE', libelle: 'Autre', prefixe: 'RN' }, 'admin-1');
    await expect(creation).rejects.toBeInstanceOf(ConflictException);
    await expect(creation).rejects.toThrow(/RN déjà utilisé par le registre RELEVE_NOTES/);
    expect(tx.registreNumerotation.create).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('modifier : libellé et activité seulement, avant/après audités', async () => {
    const { service, tx, audit } = construire();
    await service.modifier('reg-1', { actif: false }, 'admin-1');
    expect(tx.registreNumerotation.update.mock.calls[0][0].data).toEqual({
      libelle: undefined,
      actif: false,
    });
    expect(audit.record.mock.calls[0][1].details).toEqual({
      avant: { libelle: 'Ancien', actif: true },
      apres: { libelle: 'Relevés de notes', actif: false },
    });
  });

  it('modifier : 400 si rien à modifier, 404 si introuvable', async () => {
    const { service, tx } = construire();
    await expect(service.modifier('reg-1', {}, 'a')).rejects.toBeInstanceOf(BadRequestException);
    tx.registreNumerotation.findUnique.mockResolvedValueOnce(null);
    await expect(service.modifier('reg-1', { actif: true }, 'a')).rejects.toBeInstanceOf(NotFoundException);
  });
});
