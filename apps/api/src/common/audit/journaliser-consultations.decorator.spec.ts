import {
  Controller,
  ForbiddenException,
  Get,
  INestApplication,
  NotFoundException,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaService } from '../../database/prisma/prisma.service';
import { EngagementsController } from '../../finance/engagements/engagements.controller';
import { LiquidationsController } from '../../finance/liquidations/liquidations.controller';
import { MarchesController, PlansPassationController } from '../../finance/marches/marches.controller';
import { OrdresRecettesController } from '../../finance/recettes/ordres-recettes.controller';
import { SubventionsController } from '../../finance/recettes/subventions.controller';
import { AuditModule } from './audit.module';
import { CLE_CONSULTATIONS, JournaliserConsultations } from './journaliser-consultations.decorator';

@Controller('essai')
@JournaliserConsultations('Marche')
class EssaiController {
  @Get()
  lister(@Query('q') _q?: string) {
    return { data: [{ id: 'a' }, { id: 'b' }], meta: {} };
  }

  @Get('refus')
  refus() {
    throw new ForbiddenException();
  }

  @Get(':id')
  detail(@Param('id') id: string) {
    if (id === 'absent') throw new NotFoundException();
    return { id, montant: '1500000.00' };
  }

  @Post()
  creer() {
    return { id: 'nouveau' };
  }
}

describe('JournaliserConsultations (REGLES § 5.3)', () => {
  const create = jest.fn();
  let app: INestApplication;
  let url: string;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AuditModule],
      controllers: [EssaiController],
      providers: [{ provide: PrismaService, useValue: { auditLog: { create } } }],
    }).compile();
    app = moduleRef.createNestApplication({ logger: false });
    app.use((req: { user: unknown }, _res: unknown, next: () => void) => {
      req.user = { id: 'u-1', roles: ['DAF'] };
      next();
    });
    await app.listen(0);
    url = (await app.getUrl()).replace('[::1]', 'localhost') + '/essai';
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    create.mockReset().mockResolvedValue({});
  });

  const trace = () => (create.mock.calls[0] as [{ data: unknown }])[0].data;

  it('liste : filtres et nombre de lignes, réponse inchangée', async () => {
    const reponse = await fetch(`${url}?q=toiture&page=2`);
    expect(await reponse.json()).toEqual({ data: [{ id: 'a' }, { id: 'b' }], meta: {} });
    expect(create).toHaveBeenCalledTimes(1);
    expect(trace()).toMatchObject({
      action: 'READ',
      entity: 'Marche',
      entityId: '*',
      utilisateurId: 'u-1',
      details: { objet: 'lister', filtres: { q: 'toiture', page: '2' }, lignes: 2 },
    });
  });

  it('détail : objet consulté, sans recopier la donnée dans le journal', async () => {
    expect((await fetch(`${url}/m-1`)).status).toBe(200);
    expect(trace()).toMatchObject({ entityId: 'm-1', details: { objet: 'detail' } });
    expect(JSON.stringify(trace())).not.toContain('1500000');
  });

  it('ni refus, ni objet absent, ni écriture ne comptent comme une consultation', async () => {
    expect((await fetch(`${url}/refus`)).status).toBe(403);
    expect((await fetch(`${url}/absent`)).status).toBe(404);
    expect((await fetch(url, { method: 'POST' })).status).toBe(201);
    expect(create).not.toHaveBeenCalled();
  });

  it('journal indisponible : aucune donnée rendue', async () => {
    create.mockRejectedValue(new Error('base indisponible'));
    const reponse = await fetch(`${url}/m-1`);
    expect(reponse.status).toBe(500);
    expect(await reponse.text()).not.toContain('1500000');
  });

  it.each([
    [EngagementsController, 'EngagementDepense'],
    [LiquidationsController, 'LiquidationDepense'],
    [OrdresRecettesController, 'OrdreRecettes'],
    [SubventionsController, 'SubventionTrimestrielle'],
    [PlansPassationController, 'PlanPassation'],
    [MarchesController, 'Marche'],
  ])('%p est journalisé', (controleur, entity) => {
    expect(Reflect.getMetadata(CLE_CONSULTATIONS, controleur)).toBe(entity);
  });
});
