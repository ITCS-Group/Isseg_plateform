import { Module } from '@nestjs/common';
import { NotificationsModule } from '../../notifications/notifications.module';
import { InterventionController } from './intervention.controller';
import { InterventionService } from './intervention.service';

@Module({
  imports: [NotificationsModule],
  controllers: [InterventionController],
  providers: [InterventionService],
  exports: [InterventionService],
})
export class InterventionModule {}
