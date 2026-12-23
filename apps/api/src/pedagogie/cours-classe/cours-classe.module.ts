import { Module } from '@nestjs/common';
import { PerimetreModule } from '../../academic/perimetre/perimetre.module';
import { MoodleSyncModule } from '../../lms-moodle/moodle-sync.module';
import { CoursClasseController } from './cours-classe.controller';
import { CoursClasseService } from './cours-classe.service';

/**
 * Module CoursClasse (Pédagogie).
 *
 * PrismaService est fourni globalement par PrismaModule (@Global).
 */
@Module({
  // Synchronisation Moodle des cours-classes (B-10b) ; périmètre de lecture (B-03).
  imports: [MoodleSyncModule, PerimetreModule],
  controllers: [CoursClasseController],
  providers: [CoursClasseService],
  exports: [CoursClasseService],
})
export class CoursClasseModule {}
