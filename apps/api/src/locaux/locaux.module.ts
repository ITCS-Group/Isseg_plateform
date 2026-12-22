import { Module } from '@nestjs/common';
import { LocalController } from './local.controller';
import { LocalService } from './local.service';

/**
 * Référentiel des locaux (chantier B-08). Module à part, hors des référentiels
 * académiques : les locaux appartiennent à l'administration (services
 * généraux) et servent aussi la maintenance des bâtiments et les laboratoires.
 * `LocalService` est exporté pour les modules qui y rattacheront leurs données.
 */
@Module({
  controllers: [LocalController],
  providers: [LocalService],
  exports: [LocalService],
})
export class LocauxModule {}
