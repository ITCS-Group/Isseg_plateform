import { Module } from '@nestjs/common';
import { PerimetreModule } from '../perimetre/perimetre.module';
import { DepartementController } from './departement.controller';
import { DepartementService } from './departement.service';

@Module({
  // Filtre de périmètre des lectures (B-03).
  imports: [PerimetreModule],
  controllers: [DepartementController],
  providers: [DepartementService],
  exports: [DepartementService],
})
export class DepartementModule {}
