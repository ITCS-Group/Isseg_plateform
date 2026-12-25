import { INestApplication, ValidationPipe, VersioningType } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { AuditModule } from '../common/audit/audit.module';
import configuration from '../config/configuration';
import { PrismaModule } from '../database/prisma/prisma.module';
import { PrismaService } from '../database/prisma/prisma.service';
import { DocumentsInterneService } from './documents-interne.service';
import { DocumentsModule } from './documents.module';
import { DocumentsService } from './documents.service';
import { EN_TETE_JETON_SERVICE } from './jeton-service.guard';

/**
 * Dépôt du PDF par le worker, avec le câblage réel du module : la requête est
 * celle de `deposerPdf` (`apps/worker/src/documents-pdf/api-documents.client.ts`).
 * Les bornes de multer ne s'exercent qu'à travers une vraie requête multipart.
 */
describe('POST /interne/documents/:id/fichier — réception multipart', () => {
  const ID = '550e8400-e29b-41d4-a716-446655440000';
  const SHA256 = 'a'.repeat(64);
  const SECRET = 'secret-de-test-documents-0123456789abcdef';
  const interne = { deposerFichier: jest.fn() };
  let app: INestApplication;
  let url: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => {
              const config = configuration();
              return { ...config, documents: { ...config.documents, secretService: SECRET } };
            },
          ],
        }),
        PrismaModule,
        AuditModule,
        DocumentsModule,
      ],
    })
      .overrideProvider(PrismaService)
      .useValue({})
      .overrideProvider(DocumentsService)
      .useValue({})
      .overrideProvider(DocumentsInterneService)
      .useValue(interne)
      .compile();
    app = moduleRef.createNestApplication({ logger: false });
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true }));
    await app.listen(0, '127.0.0.1');
    url = `${await app.getUrl()}/v1/interne/documents/${ID}/fichier`;
  });

  afterAll(() => app.close());

  beforeEach(() => interne.deposerFichier.mockReset().mockResolvedValue({ id: ID, statut: 'GENERE' }));

  function deposer(champs: Record<string, string>, jeton = SECRET) {
    const formulaire = new FormData();
    for (const [cle, valeur] of Object.entries(champs)) formulaire.append(cle, valeur);
    formulaire.append('fichier', new Blob(['%PDF-1.7'], { type: 'application/pdf' }), 'releve.pdf');
    return fetch(url, { method: 'POST', headers: { [EN_TETE_JETON_SERVICE]: jeton }, body: formulaire });
  }

  it('accepte le PDF et son empreinte', async () => {
    const res = await deposer({ sha256: SHA256 });
    expect({ statut: res.status, corps: await res.json() }).toEqual({
      statut: 200,
      corps: { id: ID, statut: 'GENERE' },
    });
    expect(interne.deposerFichier).toHaveBeenCalledWith(
      ID,
      expect.objectContaining({ mimetype: 'application/pdf', size: 8 }),
      SHA256,
    );
  });

  it('refuse toujours un champ de trop, et un jeton faux', async () => {
    expect((await deposer({ sha256: SHA256, autre: 'x' })).status).toBe(400);
    expect((await deposer({ sha256: SHA256 }, 'faux')).status).toBe(401);
    expect(interne.deposerFichier).not.toHaveBeenCalled();
  });
});
