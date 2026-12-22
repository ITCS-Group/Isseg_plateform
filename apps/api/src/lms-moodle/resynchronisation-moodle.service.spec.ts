import {
  ConflictException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { AuditService } from '../common/audit/audit.service';
import { ResynchroniserMoodleDto } from './dto/resynchroniser-moodle.dto';
import type { MoodleSyncService } from './moodle-sync.service';
import { ResynchronisationMoodleService } from './resynchronisation-moodle.service';

const UUID = '44444444-4444-4444-8444-444444444444';

function makeMoodle(actif = true) {
  return {
    estActif: jest.fn().mockReturnValue(actif),
    resynchroniserUtilisateur: jest.fn().mockResolvedValue({ statut: 'EMIS', evenements: 3 }),
    resynchroniserCoursClasse: jest.fn().mockResolvedValue({ statut: 'EMIS', evenements: 6 }),
  };
}

describe('ResynchronisationMoodleService', () => {
  const tx = { auditLog: { create: jest.fn().mockResolvedValue({}) } };
  let prisma: { $transaction: jest.Mock };
  let audit: AuditService;
  let moodle: ReturnType<typeof makeMoodle>;
  let service: ResynchronisationMoodleService;

  beforeEach(() => {
    prisma = { $transaction: jest.fn((callback: (client: unknown) => unknown) => callback(tx)) };
    audit = new AuditService();
    jest.spyOn(audit, 'record');
    moodle = makeMoodle();
    service = new ResynchronisationMoodleService(
      prisma as never,
      audit,
      moodle as unknown as MoodleSyncService,
    );
  });

  it('UTILISATEUR : réémet dans la transaction et journalise dans la même transaction', async () => {
    await expect(
      service.resynchroniser({ type: 'UTILISATEUR', id: UUID }, 'admin-1'),
    ).resolves.toEqual({ type: 'UTILISATEUR', id: UUID, evenements: 3 });

    expect(moodle.resynchroniserUtilisateur).toHaveBeenCalledWith(tx, UUID);
    expect(moodle.resynchroniserCoursClasse).not.toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalledTimes(1);
    expect(audit.record).toHaveBeenCalledWith(tx, {
      action: 'CREATE',
      entity: 'SynchronisationMoodle',
      entityId: UUID,
      actorId: 'admin-1',
      details: { type: 'UTILISATEUR', evenements: 3 },
    });
  });

  it('COURS_CLASSE : réémet la séquence du cours-classe', async () => {
    await expect(
      service.resynchroniser({ type: 'COURS_CLASSE', id: UUID }, 'admin-1'),
    ).resolves.toEqual({ type: 'COURS_CLASSE', id: UUID, evenements: 6 });
    expect(moodle.resynchroniserCoursClasse).toHaveBeenCalledWith(tx, UUID);
    expect((audit.record as jest.Mock).mock.calls[0][1].details).toEqual({
      type: 'COURS_CLASSE',
      evenements: 6,
    });
  });

  it('option désactivée → 409, aucune transaction ni audit', async () => {
    moodle.estActif.mockReturnValue(false);
    await expect(
      service.resynchroniser({ type: 'UTILISATEUR', id: UUID }, 'admin-1'),
    ).rejects.toThrow(ConflictException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('cible introuvable → 404 sans audit', async () => {
    moodle.resynchroniserCoursClasse.mockResolvedValue({ statut: 'INTROUVABLE' });
    await expect(
      service.resynchroniser({ type: 'COURS_CLASSE', id: UUID }, 'admin-1'),
    ).rejects.toThrow(NotFoundException);
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('cible non éligible → 422 avec le motif, sans audit', async () => {
    moodle.resynchroniserUtilisateur.mockResolvedValue({ statut: 'NON_ELIGIBLE', motif: 'motif' });
    await expect(
      service.resynchroniser({ type: 'UTILISATEUR', id: UUID }, 'admin-1'),
    ).rejects.toThrow(new UnprocessableEntityException('motif'));
    expect(audit.record).not.toHaveBeenCalled();
  });
});

describe('ResynchroniserMoodleDto', () => {
  async function erreurs(corps: Record<string, unknown>) {
    const erreursValidation = await validate(plainToInstance(ResynchroniserMoodleDto, corps), {
      whitelist: true,
      forbidNonWhitelisted: true,
    });
    return erreursValidation.map((erreur) => erreur.property);
  }

  it('accepte UTILISATEUR et COURS_CLASSE avec un UUID', async () => {
    await expect(erreurs({ type: 'UTILISATEUR', id: UUID })).resolves.toEqual([]);
    await expect(erreurs({ type: 'COURS_CLASSE', id: UUID })).resolves.toEqual([]);
  });

  it('refuse un type inconnu, un identifiant non UUID et tout champ en trop', async () => {
    await expect(erreurs({ type: 'FILIERE', id: UUID })).resolves.toEqual(['type']);
    await expect(erreurs({ type: 'UTILISATEUR', id: '42' })).resolves.toEqual(['id']);
    await expect(erreurs({ type: 'UTILISATEUR', id: UUID, force: true })).resolves.toEqual(['force']);
  });
});
