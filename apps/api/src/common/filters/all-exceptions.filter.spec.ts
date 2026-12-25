import { ArgumentsHost, ConflictException, HttpStatus } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AllExceptionsFilter, DELAI_REESSAI_SECONDES } from './all-exceptions.filter';

function hote(method = 'GET') {
  const response = {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
    setHeader: jest.fn(),
  };
  const host = {
    switchToHttp: () => ({ getResponse: () => response, getRequest: () => ({ url: '/api/v1/courriers', method }) }),
  } as unknown as ArgumentsHost;
  return { host, response };
}

const prismaConnue = (code: string, message = `erreur ${code}`) =>
  new Prisma.PrismaClientKnownRequestError(message, { code, clientVersion: '5.22.0' });

describe('AllExceptionsFilter', () => {
  const filtre = new AllExceptionsFilter();

  beforeAll(() => {
    jest.spyOn(filtre['logger'], 'warn').mockImplementation(() => undefined);
    jest.spyOn(filtre['logger'], 'error').mockImplementation(() => undefined);
  });

  const inconnue = (postgres: string) =>
    new Prisma.PrismaClientUnknownRequestError(
      'Error occurred during query execution:\nConnectorError(ConnectorError { user_facing_error: None, ' +
        `kind: QueryError(PostgresError { code: "${postgres}", message: "détail interne" }) })`,
      { clientVersion: '5.22.0' },
    );
  const brute = (postgres: string) =>
    new Prisma.PrismaClientKnownRequestError(`Raw query failed. Code: \`${postgres}\``, {
      code: 'P2010',
      clientVersion: '5.22.0',
      meta: { code: postgres },
    });

  it.each([
    ['P2034', prismaConnue('P2034')],
    ['P1001', prismaConnue('P1001')],
    ['P1008', prismaConnue('P1008')],
    ['interblocage, requête Prisma', inconnue('40P01')],
    ['interblocage, SQL brut', brute('40P01')],
    ['délai SQL, requête Prisma', inconnue('57014')],
    ['délai SQL, SQL brut', brute('57014')],
    ['trop de connexions', brute('53300')],
  ])('%s : 503 avec Retry-After, sans détail technique', (_cas, erreur) => {
    const { host, response } = hote('POST');
    filtre.catch(erreur, host);
    expect(response.status).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
    expect(response.setHeader).toHaveBeenCalledWith('Retry-After', String(DELAI_REESSAI_SECONDES));
    const corps = JSON.stringify(response.json.mock.calls[0][0]);
    expect(corps).toMatch(/réessayez/);
    expect(corps).not.toMatch(/P\d{4}|4\dP01|57014|Postgres|détail interne/);
  });

  it.each([
    ['P1017', prismaConnue('P1017')],
    ['arrêt du serveur', brute('57P01')],
    ['transaction inactive interrompue', inconnue('25P03')],
  ])('connexion coupée (%s) : une écriture est à vérifier, une lecture à refaire', (_cas, erreur) => {
    const ecriture = hote('POST');
    filtre.catch(erreur, ecriture.host);
    expect(ecriture.response.status).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
    expect(ecriture.response.json.mock.calls[0][0].message).toMatch(/vérifiez si l'opération a été enregistrée/);

    const lecture = hote('GET');
    filtre.catch(erreur, lecture.host);
    expect(lecture.response.json.mock.calls[0][0].message).toMatch(/réessayez/);
  });

  // Les vraies erreurs ne deviennent pas des erreurs passagères.
  it.each([
    ['unicité, SQL brut', brute('23505'), HttpStatus.BAD_REQUEST],
    ['contrainte CHECK, requête Prisma', inconnue('23514'), HttpStatus.INTERNAL_SERVER_ERROR],
  ])('%s : statut inchangé, sans Retry-After', (_cas, erreur, statut) => {
    const { host, response } = hote('POST');
    filtre.catch(erreur, host);
    expect(response.status).toHaveBeenCalledWith(statut);
    expect(response.setHeader).not.toHaveBeenCalled();
  });

  it.each([
    ['P2028', 'Transaction API error: Unable to start a transaction in the given time.'],
    ['P2024', 'Timed out fetching a new connection from the connection pool.'],
  ])('%s (base surchargée) : 503 avec Retry-After, sans détail technique', (code, message) => {
    const { host, response } = hote();
    filtre.catch(prismaConnue(code, message), host);
    expect(response.status).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
    expect(response.setHeader).toHaveBeenCalledWith('Retry-After', String(DELAI_REESSAI_SECONDES));
    const corps = response.json.mock.calls[0][0];
    expect(corps).toMatchObject({ statusCode: 503, path: '/api/v1/courriers' });
    expect(corps.message).toMatch(/réessayez/);
    expect(JSON.stringify(corps)).not.toContain(code);
  });

  it('base injoignable (initialisation) : 503 avec Retry-After', () => {
    const { host, response } = hote();
    filtre.catch(new Prisma.PrismaClientInitializationError('Can’t reach database server', '5.22.0'), host);
    expect(response.status).toHaveBeenCalledWith(HttpStatus.SERVICE_UNAVAILABLE);
    expect(response.setHeader).toHaveBeenCalledWith('Retry-After', String(DELAI_REESSAI_SECONDES));
  });

  it.each([
    ['P2002', HttpStatus.CONFLICT],
    ['P2025', HttpStatus.NOT_FOUND],
    ['P2003', HttpStatus.BAD_REQUEST],
    ['P9999', HttpStatus.BAD_REQUEST],
  ])('%s : %i, sans Retry-After', (code, statut) => {
    const { host, response } = hote();
    filtre.catch(prismaConnue(code), host);
    expect(response.status).toHaveBeenCalledWith(statut);
    expect(response.setHeader).not.toHaveBeenCalled();
  });

  it('HttpException : statut et message transmis tels quels', () => {
    const { host, response } = hote();
    filtre.catch(new ConflictException('Version périmée'), host);
    expect(response.status).toHaveBeenCalledWith(HttpStatus.CONFLICT);
    expect(response.json.mock.calls[0][0].message).toBe('Version périmée');
    expect(response.setHeader).not.toHaveBeenCalled();
  });

  it('erreur inattendue : 500 sans détail', () => {
    const { host, response } = hote();
    filtre.catch(new Error('secret interne'), host);
    expect(response.status).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(JSON.stringify(response.json.mock.calls[0][0])).not.toContain('secret interne');
  });
});
