import { RequestMethod } from '@nestjs/common';
import { GUARDS_METADATA, METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { Reflector } from '@nestjs/core';
import { lireConfigLimitation } from '../limitation/limitation.config';
import { QUOTA_KEY } from '../limitation/quota.decorator';
import { IS_PUBLIC_KEY } from '../common/decorators/public.decorator';
import { ROLES_KEY } from '../common/decorators/roles.decorator';
import { DocumentsInterneController } from './documents-interne.controller';
import { DocumentsController } from './documents.controller';
import { JetonServiceGuard } from './jeton-service.guard';
import { RegistresController } from './registres.controller';

const reflector = new Reflector();

function routes(classe: { prototype: object }) {
  const prototype = classe.prototype as Record<string, object>;
  return Object.getOwnPropertyNames(prototype)
    .filter((nom) => nom !== 'constructor')
    .map((nom) => ({
      nom,
      methode: Reflect.getMetadata(METHOD_METADATA, prototype[nom]) as RequestMethod,
      chemin: Reflect.getMetadata(PATH_METADATA, prototype[nom]) as string,
      roles: reflector.get<string[]>(ROLES_KEY, prototype[nom] as () => void),
      public: reflector.get<boolean>(IS_PUBLIC_KEY, prototype[nom] as () => void),
    }));
}

describe('RegistresController — RBAC', () => {
  it('ADMIN sur toute la classe, aucune route publique ni élargie', () => {
    expect(Reflect.getMetadata(PATH_METADATA, RegistresController)).toBe('registres-numerotation');
    expect(reflector.get(ROLES_KEY, RegistresController)).toEqual(['ADMIN']);
    for (const route of routes(RegistresController)) {
      expect(route.roles).toBeUndefined();
      expect(route.public).toBeUndefined();
    }
  });
});

describe('DocumentsController — RBAC', () => {
  it('seule la vérification est publique ; liste, démonstration, relance et révocation : ADMIN', () => {
    expect(reflector.get(ROLES_KEY, DocumentsController)).toBeUndefined();
    expect(reflector.get(IS_PUBLIC_KEY, DocumentsController)).toBeUndefined();
    const parNom = Object.fromEntries(routes(DocumentsController).map((r) => [r.nom, r]));

    expect(parNom.verifier).toMatchObject({
      methode: RequestMethod.GET,
      chemin: 'verification/:jeton',
      public: true,
      roles: undefined,
    });
    expect(parNom.findAll).toMatchObject({ roles: ['ADMIN'], public: undefined });
    expect(parNom.demonstration).toMatchObject({ roles: ['ADMIN'], public: undefined });
    expect(parNom.relancer).toMatchObject({ roles: ['ADMIN'], public: undefined });
    expect(parNom.revoquer).toMatchObject({
      methode: RequestMethod.POST,
      chemin: ':id/revocation',
      roles: ['ADMIN'],
      public: undefined,
    });
    // Lecture d'un document : authentifié, droits vérifiés par le service.
    expect(parNom.findOne).toMatchObject({ chemin: ':id', roles: undefined, public: undefined });
  });

  it('la vérification publique est limitée en débit', () => {
    expect(Reflect.getMetadata(QUOTA_KEY, DocumentsController.prototype.verifier)).toBe('verification');
    expect(lireConfigLimitation({}).quotas.verification.max).toBe(20);
  });
});

describe('DocumentsInterneController — secret de service', () => {
  it('public pour le JWT mais protégé par JetonServiceGuard sur toute la classe', () => {
    expect(Reflect.getMetadata(PATH_METADATA, DocumentsInterneController)).toBe('interne/documents');
    expect(reflector.get(IS_PUBLIC_KEY, DocumentsInterneController)).toBe(true);
    expect(Reflect.getMetadata(GUARDS_METADATA, DocumentsInterneController)).toEqual([JetonServiceGuard]);
    expect(routes(DocumentsInterneController).map((r) => [r.methode, r.chemin])).toEqual([
      [RequestMethod.GET, ':id/contenu'],
      [RequestMethod.POST, ':id/fichier'],
      [RequestMethod.POST, ':id/echec'],
    ]);
  });
});
