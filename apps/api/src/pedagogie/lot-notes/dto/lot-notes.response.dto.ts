import { ApiProperty } from '@nestjs/swagger';
import { DecisionCircuitNotes, EtapeCircuitNotes, SessionNotes } from '@prisma/client';
import { PaginationMetaDto } from '../../../common/dto/pagination.dto';

/** Résumé de la dernière présentation d'un lot aux étudiants (N-02b). */
export class ResumePresentationResponseDto {
  @ApiProperty({ description: 'Numéro de la présentation (une par soumission du lot)' })
  numero: number;

  @ApiProperty()
  ouverteLe: Date;

  @ApiProperty({ description: 'Fin du délai de réaction des étudiants' })
  echeance: Date;

  @ApiProperty({ nullable: true, type: Date, description: 'Clôture (transmission ou interruption)' })
  clotureeLe: Date | null;

  @ApiProperty({ description: 'Vrai si la présentation s’est close par la transmission à la section' })
  transmise: boolean;

  @ApiProperty()
  nombreEtudiants: number;

  @ApiProperty()
  nombreValidees: number;

  @ApiProperty()
  nombreContestees: number;

  @ApiProperty({ nullable: true, type: Number, description: 'Étudiants sans réponse, connus à la clôture' })
  nombreSansReaction: number | null;
}

export class LotNotesResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ format: 'uuid', description: 'UUID du CoursClasse du lot' })
  coursClasseId: string;

  @ApiProperty({ format: 'uuid', description: 'UUID de l’année universitaire du lot' })
  anneeId: string;

  @ApiProperty({ enum: SessionNotes })
  session: SessionNotes;

  @ApiProperty({ enum: EtapeCircuitNotes, description: 'Étape courante du circuit de validation' })
  etapeCourante: EtapeCircuitNotes;

  @ApiProperty({ description: 'Version du lot (verrou optimiste des futures transitions)' })
  version: number;

  @ApiProperty({
    nullable: true,
    type: Date,
    description: 'Date de publication par le Grand Conseil (N-04) ; nulle tant que le lot n’est pas publié',
  })
  publieLe: Date | null;

  @ApiProperty({
    description: 'Numéro de la dernière version rectificative après publication (N-06) ; 0 sinon',
  })
  versionRectificative: number;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;

  @ApiProperty({ description: 'Code du cours (CoursScenarise.codeCours)', example: 'SEDU-L3-S1-101' })
  coursCode: string;

  @ApiProperty({ description: 'Intitulé du cours (CoursScenarise.titre)' })
  coursTitre: string;

  @ApiProperty({ description: 'Code de la classe (Classe.codeClasse)' })
  classeCode: string;

  @ApiProperty({ description: 'Libellé de la classe (Classe.libelle)' })
  classeLibelle: string;

  @ApiProperty({ description: 'Libellé de l’année universitaire', example: '2026-2027' })
  anneeLibelle: string;

  @ApiProperty({
    type: ResumePresentationResponseDto,
    nullable: true,
    description: 'Dernière présentation des notes aux étudiants (N-02b) ; nulle avant la première soumission',
  })
  presentation: ResumePresentationResponseDto | null;
}

export class DecisionLotNotesResponseDto {
  @ApiProperty({ format: 'uuid' })
  id: string;

  @ApiProperty({ enum: EtapeCircuitNotes, description: 'Étape à laquelle la décision a été prise' })
  etape: EtapeCircuitNotes;

  @ApiProperty({ enum: DecisionCircuitNotes })
  decision: DecisionCircuitNotes;

  @ApiProperty({ enum: EtapeCircuitNotes, description: 'Étape du lot après la décision' })
  etapeResultante: EtapeCircuitNotes;

  @ApiProperty({ format: 'uuid', description: 'UUID de l’utilisateur qui a pris la décision' })
  approbateurId: string;

  @ApiProperty()
  approbateurNom: string;

  @ApiProperty()
  approbateurPrenom: string;

  @ApiProperty({ nullable: true, type: String, description: 'Motif (obligatoire si rejet ou renvoi)' })
  motif: string | null;

  @ApiProperty()
  decidedAt: Date;
}

export class LotNotesDetailResponseDto extends LotNotesResponseDto {
  @ApiProperty({
    type: [DecisionLotNotesResponseDto],
    description: 'Historique des décisions, de la plus ancienne à la plus récente',
  })
  decisions: DecisionLotNotesResponseDto[];
}

export class PaginatedLotNotesResponseDto {
  @ApiProperty({ type: [LotNotesResponseDto] })
  data: LotNotesResponseDto[];

  @ApiProperty({ type: PaginationMetaDto })
  meta: PaginationMetaDto;
}
