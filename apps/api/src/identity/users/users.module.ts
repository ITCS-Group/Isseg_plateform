import { Module } from '@nestjs/common';
import { MoodleSyncModule } from '../../lms-moodle/moodle-sync.module';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';

@Module({
  // Synchronisation Moodle des comptes étudiant et enseignant (B-10b).
  imports: [MoodleSyncModule],
  controllers: [UsersController],
  providers: [UsersService],
  exports: [UsersService],
})
export class UsersModule {}
