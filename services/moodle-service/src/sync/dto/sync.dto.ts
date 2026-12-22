import { IsEmail, IsIn, IsNotEmpty, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

/*
 * DTO des routes de synchronisation. La ValidationPipe globale tourne en
 * whitelist + forbidNonWhitelisted : tout champ non déclaré ici est rejeté
 * (400). Les `idnumber` sont les identifiants UUID de la plateforme ISSEG ;
 * les longueurs maximales reprennent celles des colonnes Moodle.
 */

export class SyncUtilisateurDto {
  /** UUID de l'utilisateur ISSEG (`Utilisateur.id`). */
  @IsUUID()
  idnumber!: string;

  @IsEmail()
  @MaxLength(100)
  email!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  prenom!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nom!: string;
}

export class SyncCategorieDto {
  /** UUID de la filière ISSEG (`Filiere.id`). */
  @IsUUID()
  idnumber!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  nom!: string;
}

export class SyncCoursDto {
  /** UUID du cours-classe ISSEG (`CoursClasse.id`). */
  @IsUUID()
  idnumber!: string;

  /** Nom abrégé Moodle, unique sur tout le site Moodle. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  shortname!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(254)
  fullname!: string;

  /** UUID de la filière ISSEG, déjà synchronisée comme catégorie. */
  @IsUUID()
  categorieIdnumber!: string;

  @IsOptional()
  @IsString()
  @MaxLength(10000)
  resume?: string;
}

export const ROLES_INSCRIPTION = ['ETUDIANT', 'ENSEIGNANT'] as const;
export type RoleInscription = (typeof ROLES_INSCRIPTION)[number];

export class SyncInscriptionDto {
  @IsUUID()
  coursIdnumber!: string;

  @IsUUID()
  utilisateurIdnumber!: string;

  @IsIn(ROLES_INSCRIPTION)
  role!: RoleInscription;
}

export class SyncDesinscriptionDto {
  @IsUUID()
  coursIdnumber!: string;

  @IsUUID()
  utilisateurIdnumber!: string;
}
