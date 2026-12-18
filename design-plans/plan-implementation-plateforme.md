# Plan d'implémentation de la plateforme ISSEG

> **Nature** : feuille de route de réalisation, du socle jusqu'aux modules
> spécialisés. Elle succède à `backend-implementation-plan.md` (chantiers
> BACK-01, 02, 06 et 07), qui est désormais entièrement exécuté.
> **Sources** : `docs/REGLES_IMPLEMENTATION.md` (règles et état de conformité au
> 18/12/2026, issus du Diagnostic institutionnel v1.0), `STATUT_MODULES.md`,
> `.claude/CLAUDE.md` et les fichiers `.claude/agent-*.md`.
> **Date** : 18/12/2026, sur `main` au commit `07e98d4`.

---

## 0. Principes de conduite

1. **Ordre imposé par le diagnostic** : P0 (socle) → P1 (notes, scolarité,
   finance, courrier, notifications, maintenance) → P2 (qualité, recherche,
   laboratoires, éditions, poste médical). Un chantier P2 ne passe pas devant un
   chantier P1 prêt à démarrer.
2. **Aucune règle métier non validée n'est codée en dur** : chaque lot qui dépend
   d'une décision listée au § 2 attend sa réponse écrite. Sans réponse, la valeur
   va en configuration.
3. **Une branche = un chantier**, jamais backend et frontend ensemble. Le backend
   est testé et fusionné avant que son frontend ne démarre (`.claude/CLAUDE.md`).
4. **Pilote avant généralisation** : chaque processus P1 est d'abord ouvert à un
   périmètre réduit (un département, un service), avec des utilisateurs relais,
   avant d'être étendu à tout l'établissement.
5. **Définition de « terminé »** pour chaque chantier :
   - compilation, lint et tests unitaires au vert ; tests d'intégration sur la
     base de test pour toute écriture en base ;
   - mutations journalisées dans `AuditLog`, listes paginées, RBAC au moindre
     privilège ;
   - liste de contrôle du § 9 de `docs/REGLES_IMPLEMENTATION.md` cochée dans la
     PR ;
   - `STATUT_MODULES.md` et le § 10 de `docs/REGLES_IMPLEMENTATION.md` mis à
     jour ;
   - pour une fonctionnalité utilisateur : courte notice d'usage par profil dans
     `docs/`.

**Taille des chantiers** (indicative, pour un développeur) : **S** ≈ 1 à 2 jours,
**M** ≈ 3 à 5 jours, **L** ≈ 1 à 2 semaines. À recalibrer après la phase 0.

---

## 1. Point de départ

| Déjà en place | Absent |
|---|---|
| Authentification, rôles, verrouillage de compte, journal d'audit des mutations | Circuit de validation des notes, réclamations, publication |
| Workflow des dossiers d'inscription (5 états), abandons et reprises, régularité | Création d'étudiant ou de dossier, champ INE, import Parcoursup, documents officiels |
| Cours, épreuves, saisie des notes avec historique | Finance (dossiers vides), marchés, courrier, maintenance des bâtiments |
| Bibliothèque complète (backend), Support IT complet (backend et écrans) | Notifications transverses, sauvegardes, routes des référentiels |
| Messagerie interne, worker et service Moodle | Écrans Scolarité, Bibliothèque, Étudiant, Finance |

---

## 2. Décisions à obtenir de l'ISSEG

Chaque décision est demandée par écrit au propriétaire métier indiqué. Le
chantier qu'elle bloque ne démarre pas sans elle.

| Code | Décision | Propriétaire pressenti | Bloque |
|---|---|---|---|
| **D-01** | Hébergement : local, cloud ou hybride (§ 10 du diagnostic) | ISSEG / MESRSI + consortium | Mise en production (phase 0 non bloquée) |
| **D-02** | Circuit définitif des notes : niveaux, rôles par niveau (dont l'existence d'un rôle `CHEF_SECTION`), qui peut rejeter, retour à quel niveau | DGA Études + chefs de département | N-02, N-03 |
| **D-03** | Calcul des notes : pondération CC / TP / examen (`agent-pedagogie.md` suppose 30/20/50 sans source), arrondis, crédits | DGA Études | N-01 (calcul), N-07 |
| **D-04** | Réclamations : durée de la période, qui instruit, effets possibles | DGA Études + Scolarité | N-05 |
| **D-05** | Format des exports Parcoursup réellement disponibles (fichier type fourni) | Scolarité | S-02 |
| **D-06** | Liste des pièces requises pour l'inscription | Scolarité | S-03 |
| **D-07** | Modèles officiels : attestation, relevé, diplôme, format du numéro, signataires | Scolarité + Direction générale | S-05, N-07 |
| **D-08** | Chaîne de dépense : types de dépense, pièces requises par type, seuils, signataires | DAF + Contrôle Financier + Agence Comptable | F-02, F-03 |
| **D-09** | Courrier : format de la numérotation, catégories, circuit de transmission | Secrétariat Central | C-01 |
| **D-10** | Sort de l'application mobile de scolarité existante (§ 8.3 du diagnostic) | Direction + service informatique | S-01 à S-05 (risque de doublon) |
| **D-11** | Plateforme de cours en ligne : Moodle ou Google Workspace | CIP + DGA Études | Toute extension Moodle |
| **D-12** | Portail Parent : dans le périmètre ou non (absent du diagnostic) | Direction / COPIL | P-01 |
| **D-13** | Poste médical : étude de confidentialité (accès, conservation, cloisonnement) | Médecin chef + Direction | M-01 |

**Démarrage immédiat sans décision** : toute la phase 0 et les chantiers T-01,
F-01 et N-01 (hors calcul des moyennes).

---

## 3. Phase 0 — Socle (P0)

Objectif : rendre la plateforme exploitable et sûre avant d'ajouter des
processus. Aucun de ces chantiers n'attend de décision métier.

| Code | Chantier | Côté | Taille | Dépend de |
|---|---|---|---|---|
| **P0-01** | Refus de démarrer en production si un secret manque ou garde sa valeur d'exemple (`configuration.ts`, `docker-compose.yml`) | Backend | S | — |
| **P0-02** | Correction du filtre `?estActif=false` (`query-user.dto.ts`) | Backend | S | — |
| **P0-03** | Sauvegarde et restauration : scripts `pg_dump` et restauration, rotation, test de restauration documenté, rédaction de `.claude/agent-devops.md` | Infra | M | — |
| **P0-04** | Routes de gestion des référentiels : `Departement`, `Filiere`, `Classe`, `AnneeUniversitaire` (activation d'une seule année à la fois) | Backend | M | — |
| **P0-05** | Référentiel étudiant : champ `ine` unique et optionnel, création d'un étudiant, création d'un dossier d'inscription (l'API n'a aujourd'hui que les transitions) | Backend | M | P0-04 |
| **P0-06** | Journal d'audit : brancher le workflow d'inscription sur `AuditService`, et journaliser la consultation de données sensibles (notes non publiées, finances) | Backend | S | — |
| **P0-07** | Renouvellement du jeton Moodle expiré et mise en veille de toute extension Moodle jusqu'à D-11 | Infra | S | — |
| **P0-08** | Écrans d'administration des référentiels | Frontend | M | P0-04 fusionné |

**Jalon J0** : socle fusionné, sauvegarde restaurée avec succès sur une base de
test, référentiels saisissables.

---

## 4. Phase 1 — Processus prioritaires (P1)

Les lots 1A à 1E peuvent avancer en parallèle s'il y a plusieurs développeurs,
à condition de respecter leurs dépendances. Avec une seule personne, l'ordre
recommandé est **T → N → S → F → C → MB**.

### Lot 1T — Notifications transverses (premier, car utilisé par tous les lots)

| Code | Chantier | Côté | Taille | Dépend de |
|---|---|---|---|---|
| **T-01** | Module `notifications` : notification dans l'application, statut lu / non lu, accusé de prise de connaissance, API de création réservée aux services internes | Backend | M | — |
| **T-02** | Envoi par e-mail (puis SMS) via une file BullMQ du worker, avec délai d'expiration, nombre de tentatives limité et sans réessai sur les opérations financières | Worker | M | T-01 |
| **T-03** | Centre de notifications dans l'en-tête de `packages/ui` | Frontend | S | T-01 fusionné |

### Lot 1N — Notes et résultats

| Code | Chantier | Côté | Taille | Dépend de |
|---|---|---|---|---|
| **N-01** | Modèle du circuit : lot de notes par cours et classe, étape courante, historique des décisions (approbateur, date, motif), migration | Backend | M | — (calcul : D-03) |
| **N-02** | Verrouillage : plus aucune modification directe d'une note dès que son lot quitte l'étape de saisie | Backend | S | N-01, D-02 |
| **N-03** | Transitions par niveau et par rôle (approuver, rejeter avec motif, renvoyer), notification du niveau suivant | Backend | L | N-01, N-02, T-01, D-02 |
| **N-04** | Publication par le Grand Conseil, mise à disposition des étudiants, preuve de communication | Backend | M | N-03 |
| **N-05** | Réclamations : ouverture à la publication, durée configurable, instruction, décision, clôture des résultats | Backend | M | N-04, D-04 |
| **N-06** | Correction après publication : demande motivée, approbation par le Directeur général, version rectificative | Backend | M | N-04 |
| **N-07** | Relevés de notes et bulletins (génération PDF par le worker) | Backend + worker | M | N-04, D-03, D-07 |
| **N-08** | Écrans : saisie enseignant, tableau de validation par niveau, consultation étudiant, réclamations | Frontend | L | backend de N-03 à N-05 fusionné |

**Pilote** : un département et une session d'examens, avec le chef de
département comme utilisateur relais.

### Lot 1S — Scolarité et parcours étudiant

| Code | Chantier | Côté | Taille | Dépend de |
|---|---|---|---|---|
| **S-01** | Audit de l'application mobile de scolarité existante, pour décider de la reprise ou du remplacement | Analyse | S | D-10 |
| **S-02** | Import des exports Parcoursup : fichier déposé, contrôles, rapport de réconciliation (importés, rejetés, doublons), validation par la Scolarité, rejouable sans doublon | Backend + worker | L | P0-05, D-05 |
| **S-03** | Pièces requises paramétrables : liste par type de dossier, contrôle de complétude avant soumission | Backend | M | D-06 |
| **S-04** | Rattachement à une classe ou un niveau, et gestion de l'écart entre inscription et présence réelle | Backend | M | P0-04 |
| **S-05** | Documents officiels (attestation de scolarité, certificat) : numéro unique, journal de délivrance, PDF archivé | Backend + worker | M | D-07 |
| **S-06** | Écrans Scolarité : dossiers, import, pièces, documents | Frontend | L | backend de S-02 à S-05 fusionné |

### Lot 1F — Finance et marchés

| Code | Chantier | Côté | Taille | Dépend de |
|---|---|---|---|---|
| **F-01** | Frais de scolarité et transactions : routes de saisie et de consultation. La régularité étudiante, calculée sur ces données, devient enfin alimentée | Backend | M | P0-05 |
| **F-02** | Chaîne de dépense : dossier d'engagement, transitions DAF → Contrôle Financier → Direction → Agence Comptable, rôles distincts, interdiction de valider son propre dossier | Backend | L | T-01, D-08 |
| **F-03** | Pièces requises par type de dépense, blocage d'un dossier incomplet, rejet motivé | Backend | M | F-02 |
| **F-04** | Marchés publics : planification → passation → exécution → contrôle → liquidation, alertes d'échéance | Backend | L | F-02 |
| **F-05** | Écrans Finance (frais, dépenses, marchés) | Frontend | L | backend fusionné |

### Lot 1C — Secrétariat Central

| Code | Chantier | Côté | Taille | Dépend de |
|---|---|---|---|---|
| **C-01** | Registre électronique des arrivées et départs : numérotation générée par le système, statut, destinataires, transmission avec accusé de réception, pièces jointes archivées | Backend | M | T-01, D-09 |
| **C-02** | Écrans du registre | Frontend | M | C-01 fusionné |

### Lot 1MB — Maintenance des bâtiments

| Code | Chantier | Côté | Taille | Dépend de |
|---|---|---|---|---|
| **MB-01** | Demandes de travaux : signalement → constat → devis → validation DAF → exécution → clôture. S'inspirer des requêtes Support IT sans fusionner les deux modules | Backend | M | T-01 |
| **MB-02** | Écrans pensés pour le mobile, puisque le service n'a pas de poste sur place | Frontend | M | MB-01 fusionné |

### Écrans des modules déjà livrés

| Code | Chantier | Côté | Taille | Dépend de |
|---|---|---|---|---|
| **W-01** | Écrans Bibliothèque (catalogue, emprunts, abonnés, documents académiques) | Frontend | L | — (backend déjà livré) |
| **W-02** | Tableau de bord Admin : brancher les indicateurs restés « Bientôt disponible » | Frontend | M | S-06, F-01 |

**Jalon J1** : notes, scolarité et notifications en pilote. **Jalon J2** :
finance, courrier et maintenance en pilote. **Jalon J3** : généralisation à tous
les départements et services concernés.

---

## 5. Phase 2 — Extensions (P2)

À prioriser selon le rapport valeur / effort une fois le jalon J3 atteint.

| Code | Chantier | Taille | Condition |
|---|---|---|---|
| **Q-01** | SIAC : dépôt des preuves par les services, rattachement aux standards ANAQ, suivi des remédiations | L | Référentiels ANAQ fournis |
| **R-01** | Recherche et masters : candidatures, sélection, sujets, encadrants, jurys, prévention des doublons de sujets | L | Processus validés par le service |
| **L-01** | Laboratoires : suivi des TP, des consommations et des équipements | M | — |
| **E-01** | Éditions universitaires : publications, ISBN | M | Processus documenté |
| **P-01** | Portail Parent : consultation en lecture seule, lien parent-étudiant vérifié | M | D-12 favorable |
| **M-01** | Poste médical : module cloisonné | L | D-13 validée — **interdit avant** |

Les services non documentés par le diagnostic (DRH, communication, sécurité,
accueil, hygiène) n'entrent dans le plan qu'après la documentation et la
validation de leurs processus.

---

## 6. Ordre et dépendances

```
Phase 0 : P0-01  P0-02  P0-03  P0-06  P0-07         (indépendants)
          P0-04 ─► P0-05 ─► (S-02, S-04, F-01)
          P0-04 ─► P0-08 (frontend)
                                   │
Phase 1 : T-01 ─► T-02, T-03       ▼
          T-01 + N-01 + D-02 ─► N-02 ─► N-03 ─► N-04 ─► N-05 / N-06 / N-07 ─► N-08
          D-05 ─► S-02 ;  D-06 ─► S-03 ;  D-07 ─► S-05 ─► S-06
          F-01 ;  T-01 + D-08 ─► F-02 ─► F-03 ─► F-04 ─► F-05
          T-01 + D-09 ─► C-01 ─► C-02
          T-01 ─► MB-01 ─► MB-02
          W-01 (dès maintenant) ;  W-02 après S-06 et F-01
                                   │
Phase 2 : Q-01, R-01, L-01, E-01, P-01 (si D-12), M-01 (si D-13)
```

**Fichiers sensibles aux conflits** (un seul chantier à la fois) :
`apps/api/prisma/schema.prisma` et ses migrations, `app.module.ts`,
`configuration.ts`, `apps/api/prisma/seed.ts`, l'en-tête et la navigation de
`packages/ui`. Deux chantiers qui créent chacun une migration ne sont pas
fusionnés le même jour : la seconde migration est régénérée après la première
fusion.

---

## 7. Accompagnement (en continu)

- **Formation par profil** : chaque fonctionnalité pilote est accompagnée d'une
  notice d'usage dans `docs/` et d'une session avec les utilisateurs relais.
- **Recette utilisateur** : avant chaque jalon, test d'acceptation avec le
  propriétaire métier sur des données de test réalistes.
- **Transfert de compétences** : documentation d'exploitation (installation,
  sauvegarde, restauration, rotation des secrets) tenue à jour pour l'équipe IT
  de l'ISSEG.
- **Infrastructure (hors code)** : l'audit technique du § 6.3 du diagnostic
  (réseau, énergie, serveur, licences) conditionne la mise en production, pas le
  développement. Il est suivi par la direction du projet.

---

## 8. Risques propres à ce plan

| Risque | Effet | Parade |
|---|---|---|
| Décisions D-02 à D-09 tardives | Lots N, S, F et C à l'arrêt | Avancer la phase 0, T-01, F-01, N-01 et W-01, qui n'en dépendent pas ; relancer les décisions au COPIL |
| Doublon avec l'application de scolarité existante | Double saisie, rejet des utilisateurs | S-01 (audit) avant S-02 à S-05 |
| Conflits de migrations entre chantiers parallèles | Branches à reprendre | Règle du § 6 sur les fichiers sensibles |
| Faible adoption | Circuits papier maintenus en parallèle | Pilotes, utilisateurs relais, écrans simples, notices par profil |
| Coupures réseau et électriques | Opérations interrompues | Transactions, idempotence, file BullMQ pour tout envoi externe |
| Périmètre qui s'élargit | Retard des P1 | Toute demande hors plan passe par un arbitrage écrit avant d'être ajoutée |
