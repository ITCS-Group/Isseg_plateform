import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ApiBearerAuth,
  ApiBody,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Public } from '../common/decorators/public.decorator';
import { AppareilsConnusService, COOKIE_APPAREIL } from '../limitation/appareils-connus.service';
import { EchecsConnexionService } from '../limitation/echecs-connexion.service';
import { QuotaRequetes } from '../limitation/quota.decorator';
import { AuthService } from './auth.service';
import { AccessTokenResponseDto } from './dto/access-token.response.dto';
import { LoginDto } from './dto/login.dto';
import { UserProfileResponseDto } from './dto/user-profile.response.dto';
import type { AuthenticatedUser } from './interfaces/auth.interfaces';

@ApiTags('Authentification')
@Controller({ path: 'auth', version: '1' })
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly config: ConfigService,
    private readonly echecsConnexion: EchecsConnexionService,
    private readonly appareils: AppareilsConnusService,
  ) {}

  // ─────────────────────────────────────────────────────────────────────────────
  // POST /api/v1/auth/login
  // ─────────────────────────────────────────────────────────────────────────────

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  // Force brute : limité par compte et IP, par compte, et par échecs d'une IP
  @QuotaRequetes('connexion')
  @ApiOperation({
    summary: 'Connexion',
    description:
      'Authentifie un utilisateur et retourne un access token JWT.' +
      '\n\n**Access token** : durée de vie courte (15 min), à inclure dans `Authorization: Bearer <token>`.' +
      '\n\n**Refresh token** : stocké automatiquement dans un cookie HttpOnly sécurisé.' +
      '\n\n⚠️ Limité par compte et par adresse IP. Cinq échecs verrouillent le compte 15 minutes, ' +
      'sauf pour un appareil déjà utilisé pour s’y connecter (cookie `appareilConnu`).',
  })
  @ApiBody({ type: LoginDto })
  @ApiResponse({
    status: 200,
    description: 'Authentification réussie',
    type: AccessTokenResponseDto,
  })
  @ApiResponse({ status: 400, description: 'Corps de requête invalide (validation DTO)' })
  @ApiResponse({ status: 401, description: 'Identifiants invalides ou compte désactivé' })
  @ApiResponse({ status: 429, description: 'Trop de tentatives — délai dans l’en-tête Retry-After' })
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AccessTokenResponseDto> {
    const { accessToken, refreshToken, jetonAppareil } = await this.authService
      .login(dto, req.cookies?.[COOKIE_APPAREIL])
      .catch(async (erreur: unknown) => {
        if (erreur instanceof UnauthorizedException) await this.echecsConnexion.signaler(req.ip);
        throw erreur;
      });

    // Stocker le refresh token dans un cookie HttpOnly
    res.cookie(
      this.config.get<string>('cookie.name', 'refreshToken'),
      refreshToken,
      {
        httpOnly: this.config.get<boolean>('cookie.httpOnly', true),
        secure: this.config.get<boolean>('cookie.secure', false),
        sameSite: this.config.get<'strict' | 'lax' | 'none'>('cookie.sameSite', 'strict'),
        maxAge: this.config.get<number>('cookie.maxAge', 7 * 24 * 60 * 60 * 1000),
        path: '/api/v1/auth',
      },
    );

    // Conservé à la déconnexion : il ne donne aucun accès sans le mot de passe.
    if (jetonAppareil) {
      res.cookie(COOKIE_APPAREIL, jetonAppareil, {
        httpOnly: true,
        secure: this.config.get<boolean>('cookie.secure', false),
        sameSite: this.config.get<'strict' | 'lax' | 'none'>('cookie.sameSite', 'strict'),
        maxAge: this.appareils.dureeMs,
        path: '/api/v1/auth',
      });
    }

    // Retourner uniquement l'access token dans le body
    return { accessToken };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // POST /api/v1/auth/refresh
  // ─────────────────────────────────────────────────────────────────────────────

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  // Compté par utilisateur du cookie, et par IP si le jeton est absent ou falsifié
  @QuotaRequetes('rafraichissement')
  @ApiOperation({
    summary: 'Rafraîchissement des tokens',
    description:
      'Émet un nouveau access token à partir du refresh token stocké dans le cookie.' +
      '\n\n⚠️ Chaque refresh token est à **usage unique** (rotation). En cas de réutilisation,' +
      ' la session est immédiatement révoquée (protection contre le vol de token).',
  })
  @ApiResponse({
    status: 200,
    description: 'Nouveau access token émis',
    type: AccessTokenResponseDto,
  })
  @ApiResponse({ status: 401, description: 'Refresh token invalide, expiré ou révoqué' })
  @ApiResponse({ status: 429, description: 'Trop de requêtes' })
  async refresh(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AccessTokenResponseDto> {
    const cookieName = this.config.get<string>('cookie.name', 'refreshToken');
    const refreshToken = req.cookies?.[cookieName];

    if (!refreshToken) {
      throw new UnauthorizedException('Refresh token manquant');
    }

    const { accessToken, refreshToken: newRefreshToken } =
      await this.authService.refresh({ refreshToken });

    // Stocker le nouveau refresh token dans le cookie (rotation)
    res.cookie(cookieName, newRefreshToken, {
      httpOnly: this.config.get<boolean>('cookie.httpOnly', true),
      secure: this.config.get<boolean>('cookie.secure', false),
      sameSite: this.config.get<'strict' | 'lax' | 'none'>('cookie.sameSite', 'strict'),
      maxAge: this.config.get<number>('cookie.maxAge', 7 * 24 * 60 * 60 * 1000),
      path: '/api/v1/auth',
    });

    // Retourner uniquement le nouvel access token dans le body
    return { accessToken };
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // GET /api/v1/auth/me
  // ─────────────────────────────────────────────────────────────────────────────

  @Get('me')
  @ApiBearerAuth('JWT')
  @ApiOperation({
    summary: 'Profil courant',
    description:
      'Retourne le profil complet de l\'utilisateur authentifié, incluant ses rôles et permissions actuels.',
  })
  @ApiResponse({ status: 200, description: 'Profil récupéré', type: UserProfileResponseDto })
  @ApiResponse({ status: 401, description: 'Token manquant ou invalide' })
  async me(@CurrentUser() user: AuthenticatedUser): Promise<UserProfileResponseDto> {
    return this.authService.getProfile(user.id);
  }

  // ─────────────────────────────────────────────────────────────────────────────
  // POST /api/v1/auth/logout
  // ─────────────────────────────────────────────────────────────────────────────

  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth('JWT')
  @ApiOperation({
    summary: 'Déconnexion',
    description:
      'Révoque le refresh token stocké en base et supprime le cookie. ' +
      'L\'access token reste valide jusqu\'à son expiration naturelle (15 min max).',
  })
  @ApiResponse({ status: 204, description: 'Déconnexion réussie' })
  @ApiResponse({ status: 401, description: 'Token manquant ou invalide' })
  async logout(
    @CurrentUser('id') userId: string,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.authService.logout(userId);

    // Supprimer le cookie de refresh token
    res.clearCookie(this.config.get<string>('cookie.name', 'refreshToken'), {
      path: '/api/v1/auth',
    });
  }
}
