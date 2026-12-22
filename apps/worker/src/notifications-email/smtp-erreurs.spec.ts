import { classerErreurSmtp, decrireErreurSmtp } from './smtp-erreurs';

function erreurSmtp(champs: Record<string, unknown>): Error {
  return Object.assign(
    new Error("Can't send mail - all recipients were rejected: 550 <x@y.test>"),
    champs,
  );
}

describe('classerErreurSmtp', () => {
  it.each([
    [{ code: 'ETIMEDOUT' }, 'transitoire'],
    [{ code: 'ECONNECTION' }, 'transitoire'],
    [{ code: 'ESOCKET' }, 'transitoire'],
    [{ code: 'EDNS' }, 'transitoire'],
    [{ code: 'ETLS' }, 'transitoire'],
    [{ code: 'ECONNREFUSED' }, 'transitoire'],
    [{ code: 'EPROTOCOL' }, 'transitoire'],
    [{}, 'transitoire'],
    [{ code: 'EENVELOPE', responseCode: 421 }, 'transitoire'],
    [{ code: 'EENVELOPE', responseCode: 450 }, 'transitoire'],
    [{ code: 'EMESSAGE', responseCode: 452 }, 'transitoire'],
    [{ code: 'EAUTH', responseCode: 454 }, 'transitoire'],
    [{ code: 'EPROTOCOL', responseCode: 503 }, 'transitoire'],
    [{ code: 'EENVELOPE', responseCode: 550 }, 'definitive'],
    [{ code: 'EENVELOPE', responseCode: 553 }, 'definitive'],
    [{ code: 'EMESSAGE', responseCode: 552 }, 'definitive'],
    [{ code: 'EAUTH', responseCode: 535 }, 'definitive'],
    [{ code: 'EENVELOPE' }, 'definitive'],
    [{ code: 'EMESSAGE' }, 'definitive'],
    [{ code: 'EAUTH' }, 'definitive'],
    [{ code: 'ENOAUTH' }, 'definitive'],
    [{ code: 'ECONFIG' }, 'definitive'],
    [{ code: 'EMAXRECIPIENTS' }, 'definitive'],
  ])('%j → %s', (champs, classe) => {
    expect(classerErreurSmtp(erreurSmtp(champs)).classe).toBe(classe);
  });

  it("classe une valeur qui n'est pas une erreur comme transitoire", () => {
    expect(classerErreurSmtp('boum')).toEqual({ classe: 'transitoire' });
    expect(classerErreurSmtp(undefined)).toEqual({ classe: 'transitoire' });
  });

  it('ne garde que le code et le code de réponse, jamais le texte du serveur', () => {
    const classee = classerErreurSmtp(
      erreurSmtp({
        code: 'EENVELOPE',
        responseCode: 550,
        response: '550 5.1.1 <x@y.test> inconnu',
      }),
    );
    expect(classee).toEqual({
      classe: 'definitive',
      code: 'EENVELOPE',
      reponse: 550,
    });
    expect(decrireErreurSmtp(classee)).toBe('code=EENVELOPE reponse=550');
  });

  it("écarte un code de forme inattendue (pas d'injection dans les journaux)", () => {
    const classee = classerErreurSmtp(
      erreurSmtp({ code: 'x@y.test\nfaux=1', responseCode: 9999 }),
    );
    expect(classee).toEqual({ classe: 'transitoire' });
    expect(decrireErreurSmtp(classee)).toBe('code=inconnu reponse=aucune');
  });
});
