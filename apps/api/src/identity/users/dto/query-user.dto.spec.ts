import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { QueryUserDto } from './query-user.dto';

// Reproduit la configuration du ValidationPipe global (`main.ts`) :
// `transform: true` + `enableImplicitConversion: true`. C'est précisément
// cette conversion implicite qui produisait `Boolean('false') === true`.
const OPTIONS_PIPE_GLOBAL = { enableImplicitConversion: true };

function transformer(payload: Record<string, unknown>) {
  return plainToInstance(QueryUserDto, payload, OPTIONS_PIPE_GLOBAL);
}

describe('QueryUserDto — filtre estActif', () => {
  describe('cas valides', () => {
    it("convertit 'true' (query string) en true", async () => {
      const dto = transformer({ estActif: 'true' });
      expect(dto.estActif).toBe(true);
      expect(await validate(dto)).toHaveLength(0);
    });

    // Régression P0-02 : ?estActif=false renvoyait les comptes actifs.
    it("convertit 'false' (query string) en false", async () => {
      const dto = transformer({ estActif: 'false' });
      expect(dto.estActif).toBe(false);
      expect(await validate(dto)).toHaveLength(0);
    });

    it('conserve les booléens natifs', async () => {
      expect(transformer({ estActif: true }).estActif).toBe(true);
      expect(transformer({ estActif: false }).estActif).toBe(false);
    });

    it('laisse estActif indéfini quand le paramètre est absent', async () => {
      const dto = transformer({});
      expect(dto.estActif).toBeUndefined();
      expect(await validate(dto)).toHaveLength(0);
    });

    it('se comporte de la même façon sans conversion implicite', async () => {
      const dto = plainToInstance(QueryUserDto, { estActif: 'false' });
      expect(dto.estActif).toBe(false);
      expect(await validate(dto)).toHaveLength(0);
    });
  });

  describe('cas invalides', () => {
    it("rejette une valeur non booléenne ('abc')", async () => {
      const dto = transformer({ estActif: 'abc' });
      const errors = await validate(dto);
      expect(errors.some((e) => e.property === 'estActif' && e.constraints?.isBoolean)).toBe(true);
    });

    it("rejette '1' au lieu de le convertir silencieusement", async () => {
      const errors = await validate(transformer({ estActif: '1' }));
      expect(errors.some((e) => e.property === 'estActif')).toBe(true);
    });
  });
});
