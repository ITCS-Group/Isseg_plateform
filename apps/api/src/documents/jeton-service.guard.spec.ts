import {
  type ExecutionContext,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { JetonServiceGuard } from './jeton-service.guard';

function guard(secret: string | null): JetonServiceGuard {
  const config = { get: jest.fn().mockReturnValue({ secretService: secret }) };
  return new JetonServiceGuard(config as unknown as ConfigService);
}

function contexte(headers: Record<string, unknown>): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ headers }) }),
  } as unknown as ExecutionContext;
}

describe('JetonServiceGuard', () => {
  it('503 si le secret n’est pas configuré, quel que soit le jeton', () => {
    expect(() => guard(null).canActivate(contexte({ 'x-service-token': 'x' }))).toThrow(
      ServiceUnavailableException,
    );
  });

  it('accepte le bon jeton', () => {
    expect(guard('s3cr3t').canActivate(contexte({ 'x-service-token': 's3cr3t' }))).toBe(true);
  });

  it.each([
    ['absent', {}],
    ['vide', { 'x-service-token': '' }],
    ['faux', { 'x-service-token': 's3cr3' }],
    ['multiple', { 'x-service-token': ['s3cr3t', 's3cr3t'] }],
  ])('401 pour un jeton %s', (_cas, headers) => {
    expect(() => guard('s3cr3t').canActivate(contexte(headers))).toThrow(UnauthorizedException);
  });
});
