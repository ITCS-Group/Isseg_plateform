import { Module } from '@nestjs/common';
import { UsersModule } from '../../identity/users/users.module';
import { EtudiantController } from './etudiant.controller';
import { EtudiantService } from './etudiant.service';

/**
 * Référentiel étudiant (P0-05). `UsersModule` fournit la création du compte
 * (hachage, unicité de l'e-mail) ; PrismaService et AuditService sont globaux.
 */
@Module({
  imports: [UsersModule],
  controllers: [EtudiantController],
  providers: [EtudiantService],
  exports: [EtudiantService],
})
export class EtudiantModule {}
