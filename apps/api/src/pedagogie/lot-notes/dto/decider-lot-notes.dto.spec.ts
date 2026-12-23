import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { DeciderLotNotesDto, MOTIF_DECISION_MAX } from './decider-lot-notes.dto';

async function erreurs(brut: Record<string, unknown>): Promise<string[]> {
  const dto = plainToInstance(DeciderLotNotesDto, brut);
  return (await validate(dto, { whitelist: true, forbidNonWhitelisted: true })).map((e) => e.property);
}

describe('DeciderLotNotesDto (N-03)', () => {
  it('approbation sans motif : valide', async () => {
    expect(await erreurs({ decision: 'APPROUVE', version: 1 })).toEqual([]);
  });

  it.each(['REJETE', 'RENVOYE'])('%s sans motif, ou motif blanc : refusé', async (decision) => {
    expect(await erreurs({ decision, version: 1 })).toEqual(['motif']);
    expect(await erreurs({ decision, version: 1, motif: '   ' })).toEqual(['motif']);
  });

  it('rejet motivé : valide, motif débarrassé des espaces', async () => {
    const dto = plainToInstance(DeciderLotNotesDto, { decision: 'REJETE', version: 2, motif: '  Erreur de barème ' });
    expect(await validate(dto)).toEqual([]);
    expect(dto.motif).toBe('Erreur de barème');
  });

  it('motif trop long : refusé', async () => {
    const motif = 'x'.repeat(MOTIF_DECISION_MAX + 1);
    expect(await erreurs({ decision: 'RENVOYE', version: 1, motif })).toEqual(['motif']);
  });

  it('décision inconnue, version absente ou nulle : refusées', async () => {
    expect(await erreurs({ decision: 'PUBLIER', version: 1 })).toContain('decision');
    expect(await erreurs({ decision: 'APPROUVE' })).toEqual(['version']);
    expect(await erreurs({ decision: 'APPROUVE', version: 0 })).toEqual(['version']);
  });
});
