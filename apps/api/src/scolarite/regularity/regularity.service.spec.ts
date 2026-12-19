import { NotFoundException } from '@nestjs/common';
import { StatutPaiement } from '@prisma/client';
import { AuditService } from '../../common/audit/audit.service';
import { RegularityService } from './regularity.service';

interface PrismaMock {
  etudiant: { findUnique: jest.Mock };
  auditLog: { create: jest.Mock };
}

const MATRICULE = 'ISSEG-2024-0123';

function makeEtudiant(overrides: Record<string, unknown> = {}) {
  return {
    id: 'etu-1',
    matriculeUnique: MATRICULE,
    inscriptions: [
      {
        id: 'insc-1',
        estActive: true,
        frais: {
          montantTotal: 1_000_000,
          montantPaye: 1_000_000,
          statutPaiement: StatutPaiement.PAYE,
          transactions: [{ dateTransaction: new Date('2026-09-01T00:00:00.000Z') }],
        },
      },
    ],
    ...overrides,
  };
}

describe('RegularityService — checkRegularity', () => {
  let service: RegularityService;
  let prisma: PrismaMock;

  beforeEach(() => {
    prisma = {
      etudiant: { findUnique: jest.fn() },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    service = new RegularityService(prisma as never, new AuditService());
  });

  it('checkRegularity (appel interne, ex. Bibliothèque) n\'écrit aucun journal de consultation', async () => {
    prisma.etudiant.findUnique.mockResolvedValue(makeEtudiant());

    await service.checkRegularity(MATRICULE);

    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });

  it('1 — étudiant introuvable → NotFoundException', async () => {
    prisma.etudiant.findUnique.mockResolvedValue(null);

    await expect(service.checkRegularity(MATRICULE)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('2 — aucune inscription active → isRegular false avec motif', async () => {
    prisma.etudiant.findUnique.mockResolvedValue(makeEtudiant({ inscriptions: [] }));

    const result = await service.checkRegularity(MATRICULE);

    expect(result).toEqual({
      isRegular: false,
      reason: 'Aucune inscription active trouvée pour cet étudiant.',
    });
  });

  it('3 — aucun dossier FraisScolarite pour l’inscription active → isRegular false', async () => {
    prisma.etudiant.findUnique.mockResolvedValue(
      makeEtudiant({ inscriptions: [{ id: 'insc-1', estActive: true, frais: null }] }),
    );

    const result = await service.checkRegularity(MATRICULE);

    expect(result.isRegular).toBe(false);
    expect(result.reason).toContain('Aucun dossier de frais');
  });

  it('4 — statutPaiement EN_ATTENTE → isRegular false, motif avec montant restant', async () => {
    prisma.etudiant.findUnique.mockResolvedValue(
      makeEtudiant({
        inscriptions: [
          {
            id: 'insc-1',
            estActive: true,
            frais: {
              montantTotal: 1_000_000,
              montantPaye: 0,
              statutPaiement: StatutPaiement.EN_ATTENTE,
              transactions: [],
            },
          },
        ],
      }),
    );

    const result = await service.checkRegularity(MATRICULE);

    expect(result.isRegular).toBe(false);
    expect(result.reason).toContain('1000000');
    expect(result.reason).toContain('EN_ATTENTE');
  });

  it('5 — statutPaiement PARTIEL → isRegular false, montant restant correct', async () => {
    prisma.etudiant.findUnique.mockResolvedValue(
      makeEtudiant({
        inscriptions: [
          {
            id: 'insc-1',
            estActive: true,
            frais: {
              montantTotal: 1_000_000,
              montantPaye: 400_000,
              statutPaiement: StatutPaiement.PARTIEL,
              transactions: [{ dateTransaction: new Date('2026-09-01T00:00:00.000Z') }],
            },
          },
        ],
      }),
    );

    const result = await service.checkRegularity(MATRICULE);

    expect(result.isRegular).toBe(false);
    expect(result.reason).toContain('600000');
  });

  it('6 — statutPaiement PAYE avec transaction complétée → isRegular true + lastPaymentDate', async () => {
    prisma.etudiant.findUnique.mockResolvedValue(makeEtudiant());

    const result = await service.checkRegularity(MATRICULE);

    expect(result).toEqual({
      isRegular: true,
      lastPaymentDate: new Date('2026-09-01T00:00:00.000Z'),
    });
  });

  it('7 — statutPaiement PAYE sans transaction COMPLETEE trouvée → isRegular true, lastPaymentDate undefined', async () => {
    prisma.etudiant.findUnique.mockResolvedValue(
      makeEtudiant({
        inscriptions: [
          {
            id: 'insc-1',
            estActive: true,
            frais: {
              montantTotal: 1_000_000,
              montantPaye: 1_000_000,
              statutPaiement: StatutPaiement.PAYE,
              transactions: [],
            },
          },
        ],
      }),
    );

    const result = await service.checkRegularity(MATRICULE);

    expect(result.isRegular).toBe(true);
    expect(result.lastPaymentDate).toBeUndefined();
  });

  it('8 — la requête Prisma filtre bien sur estActive et matriculeUnique', async () => {
    prisma.etudiant.findUnique.mockResolvedValue(makeEtudiant());

    await service.checkRegularity(MATRICULE);

    expect(prisma.etudiant.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({ where: { matriculeUnique: MATRICULE } }),
    );
    const call = prisma.etudiant.findUnique.mock.calls[0][0];
    expect(call.include.inscriptions.where).toEqual({ estActive: true });
  });
});

// ── Journal de consultation (P0-06) ──────────────────────────────────────────
describe('RegularityService — consultRegularity', () => {
  const ACTOR = 'user-bibliothecaire-1';
  let service: RegularityService;
  let audit: AuditService;
  let prisma: PrismaMock;

  beforeEach(() => {
    prisma = {
      etudiant: { findUnique: jest.fn() },
      auditLog: { create: jest.fn().mockResolvedValue({}) },
    };
    audit = new AuditService();
    jest.spyOn(audit, 'recordConsultation');
    service = new RegularityService(prisma as never, audit);
  });

  const auditData = () => prisma.auditLog.create.mock.calls[0][0].data;

  it('écrit UNE entrée READ, entityId = matricule consulté, via this.prisma', async () => {
    prisma.etudiant.findUnique.mockResolvedValue(makeEtudiant());

    const result = await service.consultRegularity(MATRICULE, ACTOR);

    expect(result.isRegular).toBe(true);
    expect(prisma.auditLog.create).toHaveBeenCalledTimes(1);
    expect((audit.recordConsultation as jest.Mock).mock.calls[0][0]).toBe(prisma);
    expect(auditData()).toMatchObject({
      action: 'READ',
      entity: 'RegulariteEtudiant',
      entityId: MATRICULE,
      utilisateurId: ACTOR,
      details: { isRegular: true },
    });
  });

  it('le montant restant dû n\'est pas recopié dans le journal', async () => {
    prisma.etudiant.findUnique.mockResolvedValue(
      makeEtudiant({
        inscriptions: [
          {
            id: 'insc-1',
            estActive: true,
            frais: {
              montantTotal: 1_000_000,
              montantPaye: 400_000,
              statutPaiement: StatutPaiement.PARTIEL,
              transactions: [],
            },
          },
        ],
      }),
    );

    const result = await service.consultRegularity(MATRICULE, ACTOR);

    expect(result.reason).toContain('600000');
    expect(auditData().details).toEqual({ isRegular: false });
    expect(JSON.stringify(auditData())).not.toContain('600000');
  });

  it('un échec d\'écriture de l\'audit fait échouer la consultation', async () => {
    prisma.etudiant.findUnique.mockResolvedValue(makeEtudiant());
    prisma.auditLog.create.mockRejectedValue(new Error('boom audit'));

    await expect(service.consultRegularity(MATRICULE, ACTOR)).rejects.toThrow('boom audit');
  });

  it('matricule inconnu (404) : aucune donnée révélée, aucun audit', async () => {
    prisma.etudiant.findUnique.mockResolvedValue(null);

    await expect(service.consultRegularity(MATRICULE, ACTOR)).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.auditLog.create).not.toHaveBeenCalled();
  });
});
