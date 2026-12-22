import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { LoanRulesService } from './loan-rules.service';

/**
 * Fournit `LoanRulesService` aux modules qui créent des abonnés ou des
 * emprunts (Bibliothèque, et Scolarité pour l'auto-abonnement à l'inscription).
 */
@Module({
  // Import explicite de ConfigModule — garantit la disponibilité de
  // ConfigService même si le module global n'est pas initialisé (cf. AuthModule).
  imports: [ConfigModule],
  providers: [LoanRulesService],
  exports: [LoanRulesService],
})
export class LoanRulesModule {}
