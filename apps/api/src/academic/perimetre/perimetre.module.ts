import { Module } from '@nestjs/common';
import { PerimetreService } from './perimetre.service';

/**
 * Périmètre académique de lecture (chantier B-03). Importé par chaque module
 * dont les lectures sont filtrées : référentiels académiques, sections,
 * personnel et pédagogie. PrismaService est fourni globalement.
 */
@Module({
  providers: [PerimetreService],
  exports: [PerimetreService],
})
export class PerimetreModule {}
