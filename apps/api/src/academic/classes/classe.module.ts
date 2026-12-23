import { Module } from '@nestjs/common';
import { PerimetreModule } from '../perimetre/perimetre.module';
import { ClasseController } from './classe.controller';
import { ClasseService } from './classe.service';

@Module({
  // Filtre de périmètre des lectures (B-03).
  imports: [PerimetreModule],
  controllers: [ClasseController],
  providers: [ClasseService],
  exports: [ClasseService],
})
export class ClasseModule {}
