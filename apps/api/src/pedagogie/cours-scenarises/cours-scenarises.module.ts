import { Module } from '@nestjs/common';
import { PerimetreModule } from '../../academic/perimetre/perimetre.module';
import { NotificationsModule } from '../../notifications/notifications.module';
import { CoursScenarisesController } from './cours-scenarises.controller';
import { CoursScenarisesService } from './cours-scenarises.service';

/** Création et validation des cours. */
@Module({
  imports: [NotificationsModule, PerimetreModule],
  controllers: [CoursScenarisesController],
  providers: [CoursScenarisesService],
})
export class CoursScenarisesModule {}
