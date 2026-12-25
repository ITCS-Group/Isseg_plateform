import { ApiProperty } from '@nestjs/swagger';
import { StatutDossier, TypeDossierInscription } from '@prisma/client';

export class EtudiantDossierDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty() nom: string;
  @ApiProperty() prenom: string;
  @ApiProperty({ nullable: true, type: String }) matricule: string | null;
  @ApiProperty({ nullable: true, type: String }) ine: string | null;
  @ApiProperty() dateNaissance: Date;
}

export class ClasseDossierDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: 'L1-A' }) libelle: string;
  @ApiProperty({ example: 'L1' }) niveau: string;
  @ApiProperty({ example: "Sciences de l'Éducation" }) filiere: string;
}

export class AnneeDossierDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ example: '2026-2027' }) libelle: string;
}

/** Une transition passée du dossier. */
export class EtapeDossierDto {
  @ApiProperty({ enum: StatutDossier, nullable: true }) de: StatutDossier | null;
  @ApiProperty({ enum: StatutDossier }) vers: StatutDossier;
  @ApiProperty() le: Date;
  @ApiProperty({ description: "Prénom et nom de l'agent" }) par: string;
  @ApiProperty({ nullable: true, type: String }) commentaire: string | null;
}

/** Fiche d'un dossier : ce qu'il faut pour l'instruire (pièces et preuves ont leurs propres routes). */
export class DossierInscriptionDetailResponseDto {
  @ApiProperty({ format: 'uuid' }) id: string;
  @ApiProperty({ enum: StatutDossier }) statutDossier: StatutDossier;
  @ApiProperty({ enum: TypeDossierInscription }) typeDossier: TypeDossierInscription;
  @ApiProperty({ description: 'À renvoyer en `expectedVersion` lors de la prochaine transition' })
  version: number;
  @ApiProperty({ type: EtudiantDossierDto }) etudiant: EtudiantDossierDto;
  @ApiProperty({ type: ClasseDossierDto }) classe: ClasseDossierDto;
  @ApiProperty({ type: AnneeDossierDto }) annee: AnneeDossierDto;
  @ApiProperty({ nullable: true, type: Date }) dateSoumission: Date | null;
  @ApiProperty({ nullable: true, type: Date }) dateValidation: Date | null;
  @ApiProperty({ nullable: true, type: String }) motifRejet: string | null;
  @ApiProperty() createdAt: Date;
  @ApiProperty({ type: [EtapeDossierDto], description: 'Transitions, de la plus ancienne à la plus récente' })
  historique: EtapeDossierDto[];
}
