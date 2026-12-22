import { Module } from '@nestjs/common';
import { MoodleSyncModule } from '../../lms-moodle/moodle-sync.module';
import { CoursClasseController } from './cours-classe.controller';
import { CoursClasseService } from './cours-classe.service';

/**
 * Module CoursClasse (Pédagogie).
 *
 * PrismaService est fourni globalement par PrismaModule (@Global).
 */
@Module({
  // Synchronisation Moodle des cours-classes (B-10b).
  imports: [MoodleSyncModule],
  controllers: [CoursClasseController],
  providers: [CoursClasseService],
  exports: [CoursClasseService],
})
export class CoursClasseModule {}
