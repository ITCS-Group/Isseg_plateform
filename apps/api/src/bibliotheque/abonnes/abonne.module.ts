import { Module } from '@nestjs/common';
import { LoanRulesModule } from '../common/loan-rules.module';
import { AbonneController } from './abonne.controller';
import { AbonneService } from './abonne.service';

@Module({
  imports: [LoanRulesModule],
  controllers: [AbonneController],
  providers: [AbonneService],
  exports: [AbonneService],
})
export class AbonneModule {}
