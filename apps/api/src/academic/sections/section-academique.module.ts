import { Module } from '@nestjs/common';
import { PerimetreModule } from '../perimetre/perimetre.module';
import { SectionAcademiqueController } from './section-academique.controller';
import { SectionAcademiqueService } from './section-academique.service';

/** Sections académiques (chantier B-03). PrismaService et AuditService sont globaux. */
@Module({
  imports: [PerimetreModule],
  controllers: [SectionAcademiqueController],
  providers: [SectionAcademiqueService],
  exports: [SectionAcademiqueService],
})
export class SectionAcademiqueModule {}
