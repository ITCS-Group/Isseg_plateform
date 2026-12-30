import { Module } from '@nestjs/common';
import { DocumentsModule } from '../../documents/documents.module';
import { AttestationService } from './attestation.service';

@Module({
  imports: [DocumentsModule],
  providers: [AttestationService],
  exports: [AttestationService],
})
export class AttestationModule {}
