import { Module } from '@nestjs/common';
import { NotificationsModule } from '../../notifications/notifications.module';
import { RequeteController } from './requete.controller';
import { RequeteService } from './requete.service';

@Module({
  imports: [NotificationsModule],
  controllers: [RequeteController],
  providers: [RequeteService],
  exports: [RequeteService],
})
export class RequeteModule {}
