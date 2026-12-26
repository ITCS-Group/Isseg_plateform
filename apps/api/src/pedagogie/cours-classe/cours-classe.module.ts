import { Module } from '@nestjs/common';
import { PerimetreModule } from '../../academic/perimetre/perimetre.module';
import { LmsMoodleModule } from '../../lms-moodle/lms-moodle.module';
import { MoodleSyncModule } from '../../lms-moodle/moodle-sync.module';
import { CoursClasseController } from './cours-classe.controller';
import { CoursClasseService } from './cours-classe.service';
import { MesCoursController } from './mes-cours.controller';
import { MesCoursService } from './mes-cours.service';

/**
 * Module CoursClasse (Pédagogie).
 *
 * PrismaService est fourni globalement par PrismaModule (@Global).
 */
@Module({
  // Synchronisation Moodle des cours-classes (B-10b), liens Moodle de l'étudiant ;
  // périmètre de lecture (B-03).
  imports: [LmsMoodleModule, MoodleSyncModule, PerimetreModule],
  // MesCoursController d'abord : `/cours-classes/mes-cours` ne doit pas être
  // pris pour `/cours-classes/:id`.
  controllers: [MesCoursController, CoursClasseController],
  providers: [CoursClasseService, MesCoursService],
  exports: [CoursClasseService],
})
export class CoursClasseModule {}
