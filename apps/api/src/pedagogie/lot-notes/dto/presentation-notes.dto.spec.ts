import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import {
  RepondrePresentationDto,
  TEXTE_PRESENTATION_MAX,
  TraiterContestationDto,
} from './presentation-notes.dto';

async function erreurs<T extends object>(cls: new () => T, brut: Record<string, unknown>): Promise<string[]> {
  const dto = plainToInstance(cls, brut);
  return (await validate(dto, { whitelist: true, forbidNonWhitelisted: true })).map((e) => e.property);
}

describe('RepondrePresentationDto (N-02b)', () => {
  it('validation sans motif, ou avec un motif vide : valide', async () => {
    expect(await erreurs(RepondrePresentationDto, { reponse: 'VALIDE' })).toEqual([]);
    expect(await erreurs(RepondrePresentationDto, { reponse: 'VALIDE', motif: '  ' })).toEqual([]);
  });

  it('contestation sans motif, ou motif blanc : refusée', async () => {
    expect(await erreurs(RepondrePresentationDto, { reponse: 'CONTESTE' })).toEqual(['motif']);
    expect(await erreurs(RepondrePresentationDto, { reponse: 'CONTESTE', motif: '   ' })).toEqual(['motif']);
  });

  it('contestation motivée : valide, motif débarrassé des espaces', async () => {
    const dto = plainToInstance(RepondrePresentationDto, {
      reponse: 'CONTESTE',
      motif: '  Note de TP oubliée ',
    });
    expect(await validate(dto)).toEqual([]);
    expect(dto.motif).toBe('Note de TP oubliée');
  });

  it('motif trop long ou non textuel : refusé, même pour une validation', async () => {
    const motif = 'x'.repeat(TEXTE_PRESENTATION_MAX + 1);
    expect(await erreurs(RepondrePresentationDto, { reponse: 'CONTESTE', motif })).toEqual(['motif']);
    expect(await erreurs(RepondrePresentationDto, { reponse: 'VALIDE', motif })).toEqual(['motif']);
    expect(await erreurs(RepondrePresentationDto, { reponse: 'CONTESTE', motif: 12 })).toEqual(['motif']);
  });

  it.each(['EN_ATTENTE', 'SANS_REACTION', 'ACCEPTE', undefined])(
    'réponse « %s » réservée au système ou inconnue : refusée',
    async (reponse) => {
      expect(await erreurs(RepondrePresentationDto, { reponse })).toContain('reponse');
    },
  );

  it('propriété inconnue : refusée (liste blanche)', async () => {
    expect(await erreurs(RepondrePresentationDto, { reponse: 'VALIDE', etudiantId: 'x' })).toEqual([
      'etudiantId',
    ]);
  });
});

describe('TraiterContestationDto (N-02b)', () => {
  it('traitement renseigné : valide, espaces retirés', async () => {
    const dto = plainToInstance(TraiterContestationDto, { traitement: '  Note corrigée. ' });
    expect(await validate(dto)).toEqual([]);
    expect(dto.traitement).toBe('Note corrigée.');
  });

  it('traitement absent, blanc ou trop long : refusé', async () => {
    expect(await erreurs(TraiterContestationDto, {})).toEqual(['traitement']);
    expect(await erreurs(TraiterContestationDto, { traitement: '  ' })).toEqual(['traitement']);
    expect(
      await erreurs(TraiterContestationDto, { traitement: 'x'.repeat(TEXTE_PRESENTATION_MAX + 1) }),
    ).toEqual(['traitement']);
  });
});
