import { ApiProperty } from '@nestjs/swagger';

export class BilanHttpDto {
  @ApiProperty() requetes!: number;
  @ApiProperty() erreurs4xx!: number;
  @ApiProperty() erreurs5xx!: number;
  @ApiProperty({ description: 'Connexion fermée par le client avant la réponse' })
  interrompues!: number;
  @ApiProperty() dureeMoyenneMs!: number;
  @ApiProperty({ description: 'Centiles arrondis à la borne supérieure de leur tranche' })
  p50Ms!: number;
  @ApiProperty() p95Ms!: number;
  @ApiProperty() p99Ms!: number;
}

export class BilanRouteDto extends BilanHttpDto {
  @ApiProperty({ example: 'GET /api/v1/etudiants/:id' })
  route!: string;
}

export class SupervisionHttpDto extends BilanHttpDto {
  @ApiProperty() fenetreMinutes!: number;
  @ApiProperty({ type: [BilanRouteDto], description: 'Les 20 routes au plus fort temps cumulé' })
  routes!: BilanRouteDto[];
}

export class AttenteConnexionDto {
  @ApiProperty() depuis!: string;
  @ApiProperty() requetes!: number;
  @ApiProperty() moyenneMs!: number;
  @ApiProperty() p95Ms!: number;
}

export class PoolDto {
  @ApiProperty() ouvertes!: number;
  @ApiProperty() occupees!: number;
  @ApiProperty() libres!: number;
  @ApiProperty({ description: 'Requêtes en attente d’une connexion à cet instant' })
  enAttente!: number;
  @ApiProperty({ type: AttenteConnexionDto }) attente!: AttenteConnexionDto;
}

export class SupervisionPostgresqlDto {
  @ApiProperty() latenceMs!: number;
  @ApiProperty({ type: PoolDto }) pool!: PoolDto;
  @ApiProperty({ description: 'Depuis le démarrage de l’instance ; le SQL est dans les journaux' })
  requetesLentes!: number;
}

export class SupervisionRedisDto {
  @ApiProperty() latenceMs!: number;
  @ApiProperty() memoireOctets!: number;
  @ApiProperty({ description: '0 : aucun plafond' }) memoireMaxOctets!: number;
}

export class SupervisionFileDto {
  @ApiProperty({ example: 'notifications-email' }) file!: string;
  @ApiProperty({ type: Number, nullable: true, description: 'null : inconnu' })
  consommateurs!: number | null;
  @ApiProperty() enAttente!: number;
  @ApiProperty() enCours!: number;
  @ApiProperty() differes!: number;
  @ApiProperty() enEchec!: number;
}

export class SupervisionOutboxDto {
  @ApiProperty() relaisActif!: boolean;
  @ApiProperty() enAttente!: number;
  @ApiProperty() enCours!: number;
  @ApiProperty() enEchec!: number;
  @ApiProperty({ description: 'Âge du plus ancien événement en attente, en secondes' })
  attenteMaxS!: number;
}

export class SupervisionResponseDto {
  @ApiProperty({ description: 'Mesures HTTP et pool : propres à cette instance' })
  instance!: string;
  @ApiProperty() demarreeLe!: string;
  @ApiProperty({ type: SupervisionHttpDto }) http!: SupervisionHttpDto;
  @ApiProperty({ type: SupervisionPostgresqlDto, nullable: true, description: 'null : ne répond pas' })
  postgresql!: SupervisionPostgresqlDto | null;
  @ApiProperty({ type: SupervisionRedisDto, nullable: true, description: 'null : inutilisé ou ne répond pas' })
  redis!: SupervisionRedisDto | null;
  @ApiProperty({ type: [SupervisionFileDto], nullable: true, description: 'null : inutilisé ou ne répond pas' })
  files!: SupervisionFileDto[] | null;
  @ApiProperty({ type: SupervisionOutboxDto, nullable: true }) outbox!: SupervisionOutboxDto | null;
}
