import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  registerDecorator,
} from 'class-validator';
import { PaginationDto, PaginationMetaDto } from '../../common/dto/pagination.dto';
import { dateExiste, FORME_HEURE, type StatutSeance } from '../horaires';

const trim = ({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value);
const MESSAGE_HEURE = '$property : heure attendue au format HH:MM (ex. 08:30)';

/** Date réelle au format AAAA-MM-JJ, sans heure ni fuseau. */
function IsJour() {
  return (cible: object, propertyName: string): void => {
    registerDecorator({
      name: 'isJour',
      target: cible.constructor,
      propertyName,
      options: { message: '$property : date attendue au format AAAA-MM-JJ' },
      validator: { validate: (valeur: unknown) => typeof valeur === 'string' && dateExiste(valeur) },
    });
  };
}

// ── Semestres ────────────────────────────────────────────────────────────────

export class DatesSemestreDto {
  @ApiProperty({ example: '2026-10-05' }) @IsJour() dateDebut: string;
  @ApiProperty({ example: '2027-02-13' }) @IsJour() dateFin: string;
}

export class CreerSemestreDto extends DatesSemestreDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() anneeId: string;
  @ApiProperty({ enum: [1, 2] }) @IsIn([1, 2]) numero: number;
}

export class ListSemestresQueryDto extends PaginationDto {
  @ApiPropertyOptional({ format: 'uuid', description: 'Par défaut, toutes les années (récentes d’abord)' })
  @IsOptional()
  @IsUUID()
  anneeId?: string;
}

export class SemestreDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) anneeId: string;
  @ApiProperty({ example: '2026-2027' }) anneeLibelle: string;
  @ApiProperty() anneeActive: boolean;
  @ApiProperty({ enum: [1, 2] }) numero: number;
  @ApiProperty({ example: '2026-10-05' }) dateDebut: string;
  @ApiProperty({ example: '2027-02-13' }) dateFin: string;
}

export class PaginatedSemestresDto {
  @ApiProperty({ type: [SemestreDto] }) data: SemestreDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}

// ── Créneaux ─────────────────────────────────────────────────────────────────

class HoraireDto {
  @ApiProperty({ example: '08:00' }) @Matches(FORME_HEURE, { message: MESSAGE_HEURE }) heureDebut: string;
  @ApiProperty({ example: '10:00' }) @Matches(FORME_HEURE, { message: MESSAGE_HEURE }) heureFin: string;

  @ApiPropertyOptional({
    format: 'uuid',
    nullable: true,
    type: String,
    description: 'Salle (référentiel des locaux) ; absente ou nulle : salle à attribuer',
  })
  @IsOptional()
  @IsUUID()
  localId?: string | null;
}

class PlaceHebdomadaireDto extends HoraireDto {
  @ApiProperty({ minimum: 1, maximum: 7, description: '1 = lundi … 7 = dimanche' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(7)
  jour: number;
}

export class CreerCreneauDto extends PlaceHebdomadaireDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() semestreId: string;
  @ApiProperty({ format: 'uuid', description: 'Cours rattaché à une classe (GET /emplois-du-temps/cours)' })
  @IsUUID()
  coursClasseId: string;
}

export class ModifierCreneauDto extends PlaceHebdomadaireDto {
  @ApiProperty({ minimum: 1, description: 'Version lue (verrou optimiste)' })
  @Type(() => Number)
  @IsInt()
  @Min(1)
  version: number;
}

export class ListCreneauxQueryDto extends PaginationDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() semestreId: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() classeId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() enseignantId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() localId?: string;
}

export class CoursDeClasseQueryDto extends PaginationDto {
  @ApiProperty({ format: 'uuid' }) @IsUUID() classeId: string;
}

export class ListClassesQueryDto extends PaginationDto {
  @ApiPropertyOptional({ maxLength: 100, description: 'Recherche dans le code et le libellé' })
  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(100)
  q?: string;
}

export class CoursPlacableDto {
  @ApiProperty({ format: 'uuid' }) coursClasseId: string;
  @ApiProperty({ example: 'SEDU-301' }) code: string;
  @ApiProperty() titre: string;
  @ApiProperty({ format: 'uuid' }) enseignantId: string;
  @ApiProperty() enseignantNom: string;
  @ApiProperty() enseignantPrenom: string;
}

export class PaginatedCoursPlacablesDto {
  @ApiProperty({ type: [CoursPlacableDto] }) data: CoursPlacableDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}

export class ClasseCreneauDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'SEDU-L3-A' }) code: string;
  @ApiProperty() libelle: string;
}

export class PaginatedClassesDto {
  @ApiProperty({ type: [ClasseCreneauDto] }) data: ClasseCreneauDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}

export class LocalCreneauDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'B1-S101' }) code: string;
  @ApiProperty() libelle: string;
  @ApiProperty() batiment: string;
}

export class CreneauDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ format: 'uuid' }) semestreId: string;
  @ApiProperty({ minimum: 1, maximum: 7 }) jour: number;
  @ApiProperty({ example: '08:00' }) heureDebut: string;
  @ApiProperty({ example: '10:00' }) heureFin: string;
  @ApiProperty({ type: CoursPlacableDto }) cours: CoursPlacableDto;
  @ApiProperty({ type: ClasseCreneauDto }) classe: ClasseCreneauDto;
  @ApiProperty({ type: LocalCreneauDto, nullable: true }) local: LocalCreneauDto | null;
  @ApiProperty() version: number;
}

export class PaginatedCreneauxDto {
  @ApiProperty({ type: [CreneauDto] }) data: CreneauDto[];
  @ApiProperty({ type: PaginationMetaDto }) meta: PaginationMetaDto;
}

// ── Séances ──────────────────────────────────────────────────────────────────

export class PeriodeQueryDto {
  @ApiProperty({ example: '2026-11-02' }) @IsJour() du: string;
  @ApiProperty({ example: '2026-11-08', description: 'Six semaines au plus après `du`' }) @IsJour() au: string;
}

export class SeancesQueryDto extends PeriodeQueryDto {
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() classeId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() enseignantId?: string;
  @ApiPropertyOptional({ format: 'uuid' }) @IsOptional() @IsUUID() localId?: string;
}

class MotifDto {
  @ApiProperty({ maxLength: 500, description: 'Lu par l’enseignant et les étudiants de la classe' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  motif: string;
}

export class AnnulerSeanceDto extends MotifDto {
  @ApiProperty({ example: '2026-11-02', description: 'Date prévue de la séance' }) @IsJour() date: string;
}

export class DeplacerSeanceDto extends HoraireDto {
  @ApiProperty({ example: '2026-11-02', description: 'Date prévue de la séance' }) @IsJour() date: string;
  @ApiProperty({ example: '2026-11-04', description: 'Dans le même semestre' }) @IsJour() nouvelleDate: string;

  @ApiProperty({ maxLength: 500, description: 'Lu par l’enseignant et les étudiants de la classe' })
  @Transform(trim)
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  motif: string;
}

export class PlaceDto {
  @ApiProperty({ example: '2026-11-04' }) date: string;
  @ApiProperty({ example: '14:00' }) heureDebut: string;
  @ApiProperty({ example: '16:00' }) heureFin: string;
}

export class SeanceDto extends PlaceDto {
  @ApiProperty({ format: 'uuid' }) creneauId: string;
  @ApiProperty({
    enum: ['PREVUE', 'ANNULEE', 'DEPLACEE', 'REPORT'],
    description:
      'PREVUE : a lieu ; ANNULEE : n’a pas lieu ; DEPLACEE : n’a plus lieu ici, voir `autre` ; ' +
      'REPORT : a lieu ici au lieu de `autre`',
  })
  statut: StatutSeance;
  @ApiProperty({ type: CoursPlacableDto }) cours: CoursPlacableDto;
  @ApiProperty({ type: ClasseCreneauDto }) classe: ClasseCreneauDto;
  @ApiProperty({ type: LocalCreneauDto, nullable: true }) local: LocalCreneauDto | null;
  @ApiProperty({ nullable: true, type: String }) motif: string | null;
  @ApiProperty({ type: PlaceDto, nullable: true }) autre: PlaceDto | null;
}
