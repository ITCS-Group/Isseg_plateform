import { Module } from '@nestjs/common';
import { MoodleClientModule } from '../moodle-client/moodle-client.module';
import { SyncController } from './sync.controller';
import { SyncService } from './sync.service';

@Module({
  imports: [MoodleClientModule],
  controllers: [SyncController],
  providers: [SyncService],
})
export class SyncModule {}
