import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ListNotificationsQueryDto } from './list-notifications-query.dto';

/**
 * Reproduit la conversion du ValidationPipe global (`main.ts`) :
 * `enableImplicitConversion: true` transformerait `'false'` en `true` sans le
 * `@Transform` qui lit la valeur brute.
 */
async function parse(query: Record<string, unknown>) {
  const dto = plainToInstance(ListNotificationsQueryDto, query, { enableImplicitConversion: true });
  const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
  return { dto, errors };
}

describe('ListNotificationsQueryDto', () => {
  it("nonLues='true' → true", async () => {
    const { dto, errors } = await parse({ nonLues: 'true' });
    expect(errors).toHaveLength(0);
    expect(dto.nonLues).toBe(true);
  });

  it("nonLues='false' → false (et non true)", async () => {
    const { dto, errors } = await parse({ nonLues: 'false' });
    expect(errors).toHaveLength(0);
    expect(dto.nonLues).toBe(false);
  });

  it('nonLues absent → undefined', async () => {
    const { dto, errors } = await parse({});
    expect(errors).toHaveLength(0);
    expect(dto.nonLues).toBeUndefined();
  });

  it("nonLues='oui' → rejeté", async () => {
    const { errors } = await parse({ nonLues: 'oui' });
    expect(errors.map((e) => e.property)).toContain('nonLues');
  });

  it('pagination convertie depuis la query string', async () => {
    const { dto, errors } = await parse({ page: '2', limit: '50' });
    expect(errors).toHaveLength(0);
    expect(dto.page).toBe(2);
    expect(dto.limit).toBe(50);
  });
});
