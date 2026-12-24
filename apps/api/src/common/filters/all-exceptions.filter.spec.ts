import { ArgumentsHost, ConflictException, HttpStatus } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AllExceptionsFilter, DELAI_REESSAI_SECONDES } from './all-exceptions.filter';

function hote() {
  const response = {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
    setHeader: jest.fn(),
  };
  const host = {
    switchToHttp: () => ({ getResponse: () => response, getRequest: () => ({ url: '/api/v1/courriers' }) }),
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
