import { Module } from '@nestjs/common';
import { PerimetreModule } from '../perimetre/perimetre.module';
import { FiliereController } from './filiere.controller';
import { FiliereService } from './filiere.service';

@Module({
  // Filtre de périmètre des lectures (B-03).
  imports: [PerimetreModule],
  controllers: [FiliereController],
  providers: [FiliereService],
  exports: [FiliereService],
})
export class FiliereModule {}
