# DOSSIER DE RÉFÉRENCE POUR LA RÉDACTION DU RAPPORT — COOPAGRI-AZA

## 0. Mode d'emploi (à lire en premier, ChatGPT)

Ce document décrit une application web qui **existe et a été exécutée**. Il est la **seule source de vérité** sur ce que l'application fait. Pour rédiger le rapport :

1. Utilise uniquement les faits écrits ici. Si un détail n'y figure pas, ne l'invente pas : écris « [à compléter par l'étudiant] ».
2. Respecte la section 17 (« Ce qu'il ne faut pas affirmer »). Elle protège l'étudiant devant le jury.
3. Distingue toujours **ce qui est réalisé et vérifié**, **ce qui est réalisé mais non vérifié**, et **ce qui n'est pas réalisé**. Les sections 15 et 16 donnent cette répartition.
4. COOPAGRI-AZA est un **cas d'étude fictif**. Ne le présente jamais comme une coopérative réelle, et n'invente ni chiffres, ni enquête, ni témoignages.
5. Écris en français, dans un style académique clair. Évite les formules creuses et les généralités qui ne s'appuient pas sur un fait de ce document.
6. Les éléments que seul l'étudiant peut fournir (contexte du mémoire, revue de littérature, enquête, résultats de terrain) sont listés en section 19. Laisse des emplacements balisés pour eux.

---

## 1. Fiche d'identité du projet

| Rubrique | Contenu |
|---|---|
| Titre du mémoire | « Conception et réalisation d'une application web de diagnostic des maladies du cacaoyer par IA : cas de COOPAGRI-AZA » |
| Nature | Application web (frontend + API + base de données), prototype académique |
| Cas d'étude | COOPAGRI-AZA, coopérative **fictive** |
| Maladie ciblée (version 1) | Swollen shoot du cacaoyer |
| Utilisateurs | Producteur, Agent |
| Langue de l'interface | Français |
| Taille du code | environ 5 800 lignes (backend, frontend, tests, SQL, feuille de style) |
| Environnement de la vérification | Linux (Ubuntu 24.04), Node.js 22, MariaDB 10.11 |
| Environnement visé par l'étudiant | Windows, Node.js 20+, MySQL 8 (non vérifié, voir section 16) |

## 2. Problématique et finalité de l'application

L'application doit aider des producteurs de cacao à obtenir **une indication** sur la présence éventuelle du swollen shoot à partir d'une **photographie** de leur plant, et permettre à un agent de la coopérative de **repérer et suivre** les cas qui demandent un examen complémentaire.

Ce que l'application apporte, techniquement :

- un parcours simple : photo → analyse → résultat prudent → historique ;
- la **traçabilité** : chaque diagnostic est enregistré avec sa date, son état, son résultat, son score et la version du modèle ;
- une **séparation des rôles** : le producteur ne voit que ses données, l'agent voit les cas à suivre ;
- la **prudence** : le résultat est une indication algorithmique, jamais un diagnostic agronomique définitif ; le doute produit un résultat « indéterminé » ;
- des **recommandations agronomiques** uniquement si elles sont validées, sourcées et datées.

## 3. Méthode de réalisation (comment l'application a été construite)

L'application a été développée **avec l'assistance d'un assistant d'intelligence artificielle (Claude, d'Anthropic)**, à partir d'un cahier des charges détaillé rédigé par l'étudiant (un « prompt maître » de 20 sections). L'étudiant doit décider de la façon d'en rendre compte dans son rapport, conformément au règlement de son établissement sur l'usage d'outils d'IA. Ne cache pas ce fait et ne l'embellis pas : décris-le simplement.

Le cahier des charges imposait une méthode par étapes, qui a été suivie :

| Étape | Contenu | Résultat concret |
|---|---|---|
| 1 | Analyse des exigences et architecture | Document d'architecture en trois couches |
| 2 | Structure du projet et dépendances | Dossiers `frontend/`, `backend/`, `database/`, `docs/` ; fichiers `package.json` |
| 3 | Base de données | `database/schema.sql` (5 tables), `database/seed.sql` (données fictives) ; schéma vérifié sur un vrai serveur |
| 4 | Backend, authentification, autorisations | API Express, sessions, rôles, validation |
| 5 | Frontend | 14 pages React, navigation selon le rôle |
| 6 | Téléversement et service d'IA | Contrôle des images, module `aiService`, deux modes |
| 7 | Historique, tableaux de bord, recommandations | Écrans et requêtes de calcul des indicateurs |
| 8 | Tests et corrections | 99 tests automatisés ; parcours réel dans un navigateur |
| 9 | Documentation | README, architecture, référence de l'API |

Principes de conduite imposés par le cahier des charges et respectés : ne pas simuler de résultat d'IA en mode réel, ne pas inventer de recommandation agronomique, ne pas déclarer un test réussi sans l'avoir exécuté, ne pas présenter une maquette comme une application fonctionnelle.

## 4. Acteurs et droits

| | Producteur | Agent | Administrateur |
|---|---|---|---|
| Création du compte | Inscription publique, utilisable aussitôt | Inscription publique (`/inscription-agent`), **en attente** jusqu'à validation par un administrateur | **Aucune inscription publique** : créé en ligne de commande par le propriétaire du système |
| Connexion | Immédiate | Refusée tant que la demande est en attente ou refusée (message explicite, donné seulement avec le bon mot de passe) | Oui |
| Envoi d'une photo | Oui | Non | Non |
| Historique de diagnostics | Les siens uniquement | Non | Non |
| Diagnostics des autres | Jamais | Lecture seule des diagnostics « à suivre » | **Jamais** (ni diagnostics, ni photos) |
| Fiches de recommandation | Validées uniquement, avec catégorie, priorité, source et date | Toutes (brouillon, validée, retirée), avec source, statut et date | Rédaction, publication, modification, retrait |
| Tableau de bord | Ses propres chiffres et ses conseils | Alertes et totaux « à suivre » | Compteurs des agents et des fiches |
| Valider, refuser, désactiver, réactiver un compte AGENT | Non | Non | **Oui** (uniquement des comptes AGENT) |
| Gestion des producteurs | Non | Non | **Non** (hors périmètre de cette version) |
| Modifier son profil | Nom et e-mail | Nom et e-mail | Nom et e-mail |

**Validation des agents.** Un agent qui s'inscrit passe par trois états : `en_attente` → `validee` (accepté) ou `refusee`. Un compte validé peut ensuite être **désactivé** (accès coupé immédiatement, même avec une session ouverte) puis **réactivé**. Chaque décision enregistre l'administrateur et la date (`decide_par`, `date_decision`). Les transitions sont contrôlées côté serveur ; un ordre impossible (ex. valider un agent déjà actif) répond `409`. Personne ne peut se donner le rôle ADMIN : ni l'inscription, ni le profil, ni les routes d'administration ne le permettent.

Un diagnostic est « à suivre » s'il a pour résultat `suspicion_swollen_shoot` ou `indetermine`, ou s'il est en état `error`. Les diagnostics `sain_selon_modele` ne sont pas exposés à l'agent. **Limite assumée :** un faux négatif du modèle n'est donc pas suivi par l'agent dans cette version.

## 5. Fonctionnalités réalisées

### 5.1 Comptes et session

- **Inscription** (producteur) : nom (2 à 120 caractères), téléphone (8 à 15 chiffres, un « + » initial accepté, espaces/points/tirets ignorés), e-mail facultatif (valide, 255 caractères maximum), mot de passe (8 à 72 caractères, au moins une lettre et un chiffre). Le téléphone et l'e-mail sont uniques.
- **Connexion** par téléphone et mot de passe. Même message d'erreur que le numéro existe ou non, ou que le compte soit désactivé.
- **Déconnexion**, **profil** (modification du nom et de l'e-mail ; le rôle et le téléphone ne sont pas modifiables).
- **Session** par cookie `httpOnly` contenant un jeton JWT signé, valable 8 heures. L'utilisateur est relu en base à chaque requête : un compte désactivé perd sa session immédiatement.
- **Session expirée** : l'interface affiche « Votre session a expiré. Veuillez vous reconnecter. » et renvoie vers la connexion.

### 5.2 Diagnostic par photographie (producteur)

1. Choix d'une image (appareil photo ou galerie sur téléphone), formats JPEG, PNG ou WebP, 5 Mo au maximum (réglable).
2. Contrôle par le navigateur (type, taille, fichier vide), **aperçu**, possibilité de **retirer** ou **remplacer** l'image.
3. Envoi : le serveur refait ses propres contrôles (type annoncé, taille, **signature réelle du fichier** par ses premiers octets).
4. Le fichier est écrit sous un **nom aléatoire** (UUID) dans un dossier privé ; une ligne est créée dans la table `diagnostic` à l'état `pending` ; le serveur répond immédiatement (code HTTP 202).
5. L'analyse s'exécute **en arrière-plan** : états `pending` → `processing` → `completed` ou `error`.
6. La page de résultat interroge le serveur toutes les 1,5 seconde, jusqu'à environ 2 minutes, puis propose de revenir plus tard.
7. Affichage du résultat avec une formulation prudente (textes exacts en section 9.3), des informations (date, état, résultat, maladie concernée, version du modèle) et les recommandations validées éventuelles.

### 5.3 Historique

Liste paginée (10 par page par défaut, 50 au maximum), du plus récent au plus ancien, avec filtres : Tous, Suspicion, Aucun signe repéré, Indéterminé, Échec technique. Chaque ligne montre la miniature, le résultat, la date et un badge « Simulation » si le résultat vient du mode démonstration. Une page de détail rouvre un diagnostic.

### 5.4 Tableau de bord du producteur

Uniquement ses propres données : nombre de diagnostics enregistrés, en cours d'analyse, avec suspicion, nombre de fiches de recommandation validées disponibles, dernier résultat, 5 diagnostics récents. Tous les chiffres sont calculés à partir de la base. Le tableau de bord affiche aussi les **conseils du dernier diagnostic avec suspicion** (fiches rattachées et classées) ou, à défaut, des conseils généraux de prévention.

### 5.5 Espace de l'agent (lecture seule)

- **Tableau de bord** : alertes des 7 derniers jours (suspicions, indéterminés, échecs techniques), totaux « à suivre », 10 derniers diagnostics à suivre. Une alerte n'apparaît que si son nombre est supérieur à zéro ; aucune alerte n'est inventée.
- **Liste « Diagnostics à suivre »** paginée, filtrable par type (suspicion, indéterminé, échec), avec le nom et le téléphone du producteur.
- **Détail** d'un diagnostic à suivre, avec la photo et les fiches affichées.
- **Fiches agronomiques** : toutes les fiches, avec source, statut de validation et date ; filtres Toutes, Validées, Brouillons, Retirées.

### 5.6 Système de recommandation

Une fiche est affichée à un producteur **seulement si** : son statut est `validee`, **et** le diagnostic est terminé, **et** le résultat est `suspicion_swollen_shoot`, **et** la fiche vise cette maladie ou est un conseil général (`id_maladie` nul). Le filtre et l'ordre sont refaits à chaque lecture : une fiche retirée disparaît immédiatement ; une fiche validée après coup est rattachée aux anciens diagnostics « suspicion » à leur prochaine consultation. La base de données **interdit** le statut `validee` sans source ni date de validation.

**Classement** : d'abord les fiches propres à la maladie détectée, puis les conseils généraux ; à spécificité égale, par priorité (3 = prioritaire, 2 = important, 1 = à connaître), puis par ancienneté (ordre stable). Le nombre de conseils est plafonné à six. Chaque conseil affiche : catégorie (« Que faire », « Surveillance », « Prévention », « Pour comprendre »), priorité, titre, description, précautions, source, date de validation et la raison de sa présence (« conseil propre à la maladie X » ou « conseil général »). S'il n'y en a aucune : « Aucune recommandation validée n'est actuellement disponible. »

**Gestion des fiches (administrateur).** L'écran `/admin/fiches` permet de rédiger une fiche, de la garder en brouillon, de la publier avec sa source et sa date, de la modifier, de la retirer ou de la republier. Des compteurs indiquent en permanence les fiches publiées, en brouillon et retirées. Les transitions de statut sont des `UPDATE` conditionnels uniques (aucune double application) et le statut ne peut pas être modifié par une simple mise à jour de contenu.

**Aucune fiche réelle n'est fournie.** Le jeu de démonstration contient quatre fiches validées, toutes marquées `[DÉMONSTRATION]` et dépourvues de conseil de traitement, de produit ou de dose, plus une fiche au statut `brouillon` qui vérifie qu'une fiche non validée reste invisible.

## 6. Architecture

Trois couches :

1. **Présentation** : React 18, React Router, Vite. Dossier `frontend/`.
2. **Métier** : Node.js, Express. Dossier `backend/`. Authentification, autorisations, validation, téléversement, intégration de l'IA.
3. **Données** : MySQL (5 tables) et un dossier privé pour les images.

À cela s'ajoute un **service d'IA externe** appelé par HTTP depuis le serveur uniquement.

Règle structurante : le navigateur ne parle **jamais** directement à la base, au dossier des images ni au service d'IA ; tout passe par l'API, qui applique les règles. En développement, Vite (port 5173) transmet les appels `/api` au backend (port 4000). En production, le backend peut servir lui-même l'interface compilée.

Organisation du code :

```
coopagri-aza/
├─ frontend/src/{components,pages,layouts,services,hooks,utils,styles}
├─ backend/src/{config,controllers,middlewares,routes,services,validators,utils}
│  └─ services/ai/   (interface IA indépendante du fournisseur)
├─ backend/tests/    (99 tests)
├─ backend/uploads/  (images privées)
├─ database/{schema.sql,seed.sql}
└─ docs/{ARCHITECTURE.md,API.md}
```

### Technologies

| Rôle | Technologie |
|---|---|
| Interface | React 18, React Router 7, Vite, CSS, icônes `lucide-react`, police `Atkinson Hyperlegible` embarquée |
| Serveur | Node.js (20 ou plus), Express 4 |
| Base | MySQL, pilote `mysql2`, requêtes SQL paramétrées (pas d'ORM) |
| Sécurité | `bcryptjs`, `jsonwebtoken`, `helmet`, `cors`, `express-rate-limit`, `cookie-parser` |
| Validation | `zod` (côté serveur), contrôles équivalents côté navigateur |
| Téléversement | `multer` (fichier gardé en mémoire jusqu'à validation) |
| Tests | lanceur de tests intégré à Node, `supertest` |

Choix justifiés : `bcryptjs` (JavaScript pur) pour éviter toute compilation native sous Windows ; requêtes paramétrées plutôt qu'un ORM pour une protection directe contre l'injection SQL et un SQL lisible dans le mémoire ; analyse en arrière-plan pour ne pas bloquer l'utilisateur si l'IA est lente.

## 7. Modèle de données (5 tables du mémoire, aucune table ajoutée)

### `utilisateur`
| Champ | Type | Contraintes |
|---|---|---|
| `id_utilisateur` | INT UNSIGNED | clé primaire, auto-incrémentée |
| `nom` | VARCHAR(120) | obligatoire |
| `telephone` | VARCHAR(20) | obligatoire, **unique** |
| `email` | VARCHAR(255) | facultatif (NULL), unique |
| `mot_de_passe_hash` | VARCHAR(255) | obligatoire (empreinte bcrypt) |
| `role` | ENUM('PRODUCTEUR','AGENT','ADMIN') | obligatoire, défaut PRODUCTEUR |
| `date_creation` | DATETIME | défaut : date courante |
| `actif` | TINYINT(1) | 0 ou 1, défaut 1 (suspension d'un compte déjà validé) |
| `statut_validation` | ENUM('validee','en_attente','refusee') | défaut `validee` ; seuls les comptes AGENT peuvent être `en_attente` ou `refusee` (contrainte CHECK `ck_utilisateur_validation`) |
| `date_decision` | DATETIME | facultatif : date de la dernière décision d'un administrateur |
| `decide_par` | INT UNSIGNED | facultatif : clé étrangère vers `utilisateur` (l'administrateur), `ON DELETE SET NULL` |

*L'ajout de l'administrateur ne crée aucune table : les cinq tables du mémoire restent les mêmes. Trois colonnes ont été ajoutées à `utilisateur` ; une base existante se met à jour sans perte de données avec `npm run db:migrate`.*

### `maladie`
`id_maladie` (clé primaire), `nom` (unique), `description` (texte, facultatif), `statut` (ENUM 'active', 'inactive'). La version 1 contient « Swollen shoot du cacaoyer ». D'autres maladies pourront être ajoutées sans changer la structure.

### `traitement` (fiche de recommandation)
`id_traitement` (clé primaire), `id_maladie` (clé étrangère **facultative** vers `maladie` : NULL = conseil général valable pour toutes les maladies), `titre`, `description`, `precautions` (facultatif), `categorie` (ENUM 'prevention', 'surveillance', 'action', 'information'), `priorite` (TINYINT, 1 à 3, contrôlée par CHECK), `source_reference` (facultatif), `date_validation` (DATE, facultatif), `statut_validation` (ENUM 'brouillon', 'validee', 'retiree', défaut 'brouillon'), `date_creation`, `date_modification`. **Contrainte CHECK** : si le statut est `validee`, alors la source **et** la date de validation sont obligatoires.

### `diagnostic`
| Champ | Type | Contraintes |
|---|---|---|
| `id_diagnostic` | INT UNSIGNED | clé primaire |
| `id_utilisateur` | INT UNSIGNED | clé étrangère obligatoire vers `utilisateur` |
| `id_maladie` | INT UNSIGNED | clé étrangère **facultative** vers `maladie` |
| `date_heure` | DATETIME | défaut : date courante |
| `chemin_image` | VARCHAR(255) | nom du fichier généré par le serveur (pas le chemin complet) |
| `etat_traitement` | ENUM('pending','processing','completed','error') | **état technique**, défaut pending |
| `resultat` | ENUM('sain_selon_modele','suspicion_swollen_shoot','indetermine') | **résultat métier**, NULL tant qu'il n'y en a pas |
| `score_confiance` | DECIMAL(5,4) | facultatif, entre 0 et 1 (CHECK) |
| `version_modele` | VARCHAR(100) | facultatif ; vaut `demo-simulation` pour un résultat simulé |

L'état technique et le résultat métier sont **deux colonnes distinctes, jamais confondues** : un diagnostic en `error` n'a pas de résultat ; un diagnostic `completed` peut avoir le résultat `indetermine`.

### `recommandation`
`id_recommandation` (clé primaire), `id_diagnostic` et `id_traitement` (clés étrangères obligatoires), `date_affichage`, `ordre_affichage`, `commentaire` (facultatif). Unicité du couple (diagnostic, fiche).

### Règles de suppression et de mise à jour

| Relation | Règle | Raison |
|---|---|---|
| utilisateur → diagnostic | RESTRICT | On désactive un compte (`actif = 0`) au lieu de le supprimer |
| maladie → diagnostic | SET NULL | L'historique est conservé |
| maladie → traitement | SET NULL | Une fiche liée à une maladie retirée du référentiel devient un conseil général |
| diagnostic → recommandation | CASCADE | Une recommandation n'existe pas sans son diagnostic |
| traitement → recommandation | RESTRICT | Une fiche déjà affichée se retire en passant à `retiree` |
| Mises à jour de clés | CASCADE | Clés auto-incrémentées, donc stables |

### Index
`(id_utilisateur, date_heure)` pour l'historique ; `(resultat, etat_traitement)` pour l'espace agent ; `(id_maladie, statut_validation)` pour la sélection des conseils ; index sur `role`, sur `statut_validation`, sur `id_traitement` de la table `recommandation` ; index d'unicité sur `telephone`, `email`, `nom` de maladie.

*Le système de recommandation n'ajoute aucune table : les cinq tables du mémoire restent les mêmes. Cinq colonnes ont été ajoutées à `traitement` (maladie visée, catégorie, priorité, dates) ; une base existante se met à jour sans perte de données avec `npm run db:migrate`.*

## 8. Interface de programmation (API REST)

Toutes les routes commencent par `/api`. Réponses en JSON : succès `{ "data": ... }` (avec `"pagination"` pour les listes), erreur `{ "error": { "code", "message", "details" } }`. Toute requête qui modifie des données doit porter l'en-tête `X-Requested-With: COOPAGRI`.

| Route | Rôle autorisé | Fonction |
|---|---|---|
| `POST /auth/register` | public | Inscription (toujours un PRODUCTEUR ; un champ `role` est refusé) |
| `POST /auth/register-agent` | public | Inscription d'un agent : compte `en_attente`, **aucune session ouverte** ; un champ `role` ou `statut_validation` est refusé |
| `POST /auth/login` | public | Connexion ; `403 COMPTE_EN_ATTENTE` ou `COMPTE_REFUSE` pour un agent non validé (avec le bon mot de passe seulement) |
| `POST /auth/logout` | public | Efface le cookie |
| `GET /auth/me` | connecté | Utilisateur courant |
| `PATCH /auth/me` | connecté | Nom et e-mail uniquement |
| `GET /ai/status` | connecté | Mode de l'IA, configurée ou non, taille maximale d'image |
| `POST /diagnostics` | producteur | Envoi d'une photo (multipart, champ `image`) ; réponse 202 |
| `GET /diagnostics` | producteur | Historique paginé (`page`, `limit`, `resultat`, `etat`) |
| `GET /diagnostics/:id` | producteur | Détail et recommandations (404 si ce n'est pas le sien) |
| `GET /diagnostics/:id/image` | producteur | Image, jamais publique |
| `GET /diagnostics/:id/recommendations` | producteur | Fiches validées rattachées |
| `GET /agent/diagnostics` | agent | Diagnostics à suivre (`type` = suspicion, indetermine, erreur) |
| `GET /agent/diagnostics/:id` et `/image` | agent | Détail et photo d'un diagnostic à suivre |
| `GET /recommendations` | producteur / agent | Fiches validées (producteur) ou toutes (agent) ; filtres `statut`, `categorie`, `maladie`, `q` |
| `GET /dashboard/producer` | producteur | Indicateurs du producteur et `conseils` personnalisés |
| `GET /dashboard/agent` | agent | Alertes et indicateurs de l'agent |
| `GET /health` | public | État de l'API et de la base |
| `GET /admin/summary` | administrateur | Compteurs des agents et des producteurs |
| `GET /admin/agents` | administrateur | Liste paginée des agents (filtre `statut`), demandes en attente d'abord |
| `PATCH /admin/agents/:id` | administrateur | `{ action: valider \| refuser \| desactiver \| reactiver }` ; `404` si ce n'est pas un AGENT ; `409` si la transition est impossible |
| `GET /admin/fiches/summary` | administrateur | Compteurs des fiches (validées, brouillons, retirées, générales) |
| `GET /admin/fiches` | administrateur | Liste paginée et filtrable (`statut`, `categorie`, `maladie`, `q`) |
| `POST /admin/fiches` | administrateur | Création d'une fiche (brouillon ou validée si source + date) |
| `GET /admin/fiches/:id`, `PATCH /admin/fiches/:id` | administrateur | Lecture et modification du contenu (le statut ne passe que par une décision) |
| `POST /admin/fiches/:id/decision` | administrateur | `{ action: valider \| retirer \| brouillon }` ; `400 FICHE_INCOMPLETE` sans source ou date ; `409` si la transition est impossible |
| `GET /admin/maladies` | administrateur | Référentiel des maladies actives (pour rattacher une fiche) |

Codes d'erreur notables : 400 données invalides ; 401 non connecté ou session expirée ; 403 rôle insuffisant ou en-tête de sécurité manquant ; 404 introuvable (y compris un diagnostic d'un autre producteur) ; 413 image trop volumineuse ; 415 format refusé ; 422 image illisible ; 429 trop de tentatives ou d'envois ; 503 service d'IA non configuré.

## 9. Module d'intelligence artificielle

### 9.1 Conception

Une **interface serveur indépendante du fournisseur** (`backend/src/services/ai/aiService.js`) est la seule porte vers l'IA. Elle expose deux fonctions : savoir si l'IA est utilisable, et analyser une image. Un adaptateur HTTP (`genericHttpProvider.js`) envoie l'image au service configuré. Changer de fournisseur ne modifie que cet adaptateur et les variables d'environnement. La clé d'API reste côté serveur (fichier `.env`) ; elle n'est jamais envoyée au navigateur ni écrite dans les journaux.

Contrat attendu du fournisseur : requête `POST` multipart avec l'image et un en-tête `Authorization: Bearer <clé>` ; réponse JSON `{ "label": "...", "score": nombre entre 0 et 1, "model_version": "..." }`.

Variables : `AI_MODE` (`real` ou `demo`), `AI_PROVIDER`, `AI_API_URL`, `AI_API_KEY`, `AI_MODEL_VERSION`, `AI_LABELS_SWOLLEN`, `AI_LABELS_HEALTHY`, `AI_TIMEOUT_MS` (20 000 par défaut), `AI_MIN_SCORE` (0,6 par défaut).

### 9.2 Normalisation des réponses vers les trois résultats métier

- réponse sans étiquette ou sans score valide (hors de l'intervalle 0 à 1) → `indetermine` ;
- score inférieur au seuil de prudence → `indetermine` ;
- étiquette appartenant à `AI_LABELS_SWOLLEN` → `suspicion_swollen_shoot` ;
- étiquette appartenant à `AI_LABELS_HEALTHY` → `sain_selon_modele` ;
- toute autre étiquette (autre maladie, classe imprévue) → `indetermine`.

Gestion des défaillances : délai dépassé, service injoignable, erreur HTTP → diagnostic à l'état `error` ; réponse non JSON ou structure inutilisable → `indetermine`. Le score est conservé tel que reçu et présenté comme une **valeur brute non calibrée** ; ce n'est pas une probabilité de maladie.

### 9.3 Deux modes strictement séparés

- **Mode réel** (défaut) : appelle le service configuré. S'il manque `AI_API_URL`, `AI_API_KEY`, `AI_LABELS_SWOLLEN` ou `AI_LABELS_HEALTHY`, l'API répond **503** avec le message : « Le service d'analyse par intelligence artificielle n'est pas encore configuré. Aucun diagnostic ne peut être lancé pour le moment. » Rien n'est enregistré et **aucun résultat n'est inventé**.
- **Mode démonstration** : résultats **simulés**, dérivés d'une empreinte du fichier, **sans regarder l'image** (la même image redonne toujours le même résultat). Ils sont marqués `demo-simulation` en base, accompagnés d'un bandeau « Mode démonstration : résultat simulé » et d'un badge « Simulation » partout. Ce mode est **refusé au démarrage en production**.

Formulations affichées au producteur (fidèles au code) :

- Suspicion : « Le modèle a repéré sur cette photo des signes qui pourraient correspondre au swollen shoot. Ce n'est pas un diagnostic confirmé : faites vérifier votre plant par un agent ou un technicien agricole avant toute décision. »
- Aucun signe : « Le modèle n'a pas repéré de signe de swollen shoot sur cette photo. Cela ne garantit pas que le plant est sain : au moindre doute, demandez l'avis d'un agent ou d'un technicien. »
- Indéterminé : « Le modèle ne peut pas conclure à partir de cette photo. Reprenez une photo nette, en plein jour, avec les feuilles, les rameaux ou les cabosses bien visibles, ou demandez l'avis d'un agent ou d'un technicien compétent. »
- Échec technique : « L'analyse n'a pas pu aboutir. Il s'agit d'un problème technique, pas d'un résultat sur votre plant. »
- Mention permanente : « Résultat fourni par un outil automatique : c'est une indication, pas un diagnostic agronomique définitif. »

### 9.4 État de l'IA (mis à jour en novembre 2026)

Le module d'IA reste indépendant du fournisseur. **Un modèle a été entraîné et évalué par l'étudiant** (section 22) et peut être branché par un petit service local (`ml/serve.py`) respectant le contrat de la section 9.1. Aucun service commercial n'a été vérifié comme capable de détecter le swollen shoot :

- L'API Plantix (Crop Health API) est un service commercial dont la page publique ne mentionne ni le cacaoyer ni le swollen shoot ; l'accès se fait sur demande de démonstration. Rien ne permet d'affirmer qu'elle convient.
- Une étude publiée (arXiv 2405.04535, « Image Classification for CSSVD Detection in Cacao Plants ») entraîne VGG16, ResNet50 et un transformeur de vision sur un jeu de données public de 17 703 images (trois classes) et rapporte environ 94 % d'exactitude pour ResNet50 sur son propre jeu de test. Ce sont les résultats d'**autres chercheurs**, sur **leur** jeu : ils ne sont pas ceux de cette application.

Les chiffres de **cette** application sont ceux de la section 22 et d'eux seuls.

## 10. Sécurité

| Risque | Mesure réalisée |
|---|---|
| Vol de mots de passe | Hachage bcrypt ; jamais de mot de passe en clair, ni dans les journaux |
| Devinette de mot de passe | 5 échecs de connexion par numéro, puis blocage de 15 minutes (429) ; plafond général de 100 requêtes d'authentification par 15 minutes et par adresse IP |
| Accès aux données d'un autre | Toutes les requêtes du producteur filtrent sur l'identifiant lu dans la **session** ; un diagnostic d'un autre répond 404 comme un identifiant inexistant |
| Élévation de rôle | Le rôle n'est jamais lu dans une requête ; les schémas de validation refusent tout champ inattendu ; les agents se créent en ligne de commande |
| Fichier piégé | Contrôle du type annoncé, de la taille, puis de la signature réelle des premiers octets ; nom de fichier généré par le serveur ; droits de fichier restreints |
| Exposition des images | Aucun dossier statique ; une image n'est servie que par une route authentifiée qui vérifie le propriétaire ; en-têtes `Cache-Control: private, no-store` |
| Injection SQL | Toutes les requêtes sont paramétrées |
| Requêtes provenant d'un site tiers | Cookie `SameSite=Lax`, CORS limité à l'adresse du frontend, en-tête `X-Requested-With` obligatoire sur les requêtes qui modifient des données |
| Vol du jeton par un script | Cookie `httpOnly` ; en-têtes de sécurité `helmet` avec une politique de contenu stricte |
| Envois abusifs | 20 envois d'images par heure et par utilisateur (429) |
| Inondation de demandes d'agents | 5 demandes d'inscription d'agent acceptées par heure et par adresse IP (429) : elles ne peuvent pas noyer la liste de validation |
| Fuite de secrets | `.env` exclu de Git ; `.env.example` sans secret ; le serveur refuse de démarrer si `JWT_SECRET` fait moins de 32 caractères ; journaux JSON qui masquent tout champ sensible |
| Mode démonstration en production | Refusé au démarrage ; `COOKIE_SECURE=true` exigé en production |

**Ce qui dépend de l'hébergeur et n'est pas dans le code** : le HTTPS (certificat, redirection), le pare-feu, les mises à jour du serveur, les sauvegardes automatiques, le chiffrement du disque.

**Sauvegarde et restauration** : documentées dans le README (export de la base avec `mysqldump`, restauration dans une base vide, sauvegarde séparée du dossier des images). Vérifiées sous Linux avec MariaDB : mêmes nombres de lignes avant et après, 4 clés étrangères retrouvées.

## 11. Interfaces (14 pages)

| N° | Page | Adresse | Rôle |
|---|---|---|---|
| 1 | Connexion | `/connexion` | public |
| 2 | Inscription | `/inscription` | public |
| 3 | Tableau de bord du producteur | `/` | producteur |
| 4 | Nouveau diagnostic | `/diagnostics/nouveau` | producteur |
| 5 | Résultat | `/diagnostics/:id/resultat` | producteur |
| 6 | Historique | `/historique` | producteur |
| 7 | Détail d'un diagnostic | `/diagnostics/:id` | producteur |
| 8 | Profil | `/profil` | tous |
| 9 | Tableau de bord de l'agent | `/agent` | agent |
| 10 | Diagnostics à suivre (liste et détail) | `/agent/diagnostics`, `/agent/diagnostics/:id` | agent |
| 11 | Fiches de recommandation | `/fiches` | producteur (validées) et agent (toutes) |
| 12 | Accès refusé / page introuvable | `/acces-refuse` et toute adresse inconnue | tous |
| 13 | Inscription d'un agent (demande en attente de validation) | `/inscription-agent` | public |
| 14 | Gestion des agents (compteurs, filtres, valider, refuser, désactiver, réactiver) | `/admin` | administrateur |
| 15 | Gestion des fiches de recommandation (rédiger, brouillon, publier, modifier, retirer, compteurs, recherche) | `/admin/fiches` | administrateur |

Caractéristiques : navigation différente selon le rôle (barre latérale sur ordinateur, barre du bas sur téléphone) ; indicateurs de chargement et squelettes de contenu ; états vides explicites ; notifications de confirmation et d'erreur ; formulaires avec messages d'erreur clairs ; bandeau et badge « Simulation » ; lien d'accès rapide au contenu ; boutons « Prendre une photo » et « Choisir dans la galerie » sur téléphone, avec dépôt d'une image par glisser-déposer sur ordinateur ; mention permanente en pied de page : « Projet académique : COOPAGRI-AZA est un cas d'étude fictif. Les résultats affichés sont des indications automatiques, à faire vérifier par une personne compétente. » Identité visuelle : vert foncé et ambre, thème agricole, police conçue pour la lisibilité, contrastes élevés et zones tactiles d'au moins 44 pixels.

## 12. Données de démonstration (fictives)

Chargées par `npm run db:init -- --seed`. Mot de passe commun : `Demo#2026`.

| Rôle | Téléphone | Usage |
|---|---|---|
| Producteur | 0100000001 | Parcours complet |
| Producteur | 0100000003 | Vérifier l'isolation entre producteurs |
| Agent | 0100000002 | Espace agent |
| Administrateur | 0100000009 | Validation des agents et gestion des fiches |
| Agent en attente | 0100000004 | Essayer l'écran de validation |

Toutes ces données portent la mention `[DEMO]` ; elles ne proviennent d'aucune vraie coopérative. Le chargement de ces données est refusé si l'application est en production. Le jeu de démonstration contient aussi quatre fiches de recommandation validées `[DÉMONSTRATION]` (sans conseil de traitement) et une fiche en brouillon.

## 13. Tests : ce qui a été exécuté

**99 tests automatisés côté serveur, 99 réussis** (dont 24 consacrés à l'administrateur, à la validation des agents et à la limitation des demandes d'inscription, et 3 ajoutés sur le schéma), exécutés sous Linux avec MariaDB 10.11 et Node 22. Ils utilisent une base séparée (`coopagri_aza_test`) : les données de développement ne sont pas touchées. Le service d'IA est remplacé par un petit serveur local de test (réponses valides, invalides, lentes, en erreur, injoignable) ; aucun vrai fournisseur n'est appelé.

| Thème | Cas couverts |
|---|---|
| Administration et validation des agents | inscription d'un agent : compte en attente, aucune session, rôle et statut non imposables ; connexion refusée avec message clair seulement si le mot de passe est bon ; accès aux routes `/admin` : 401, 403 (producteur, agent), 200 (administrateur) ; valider, refuser, désactiver, réactiver ; accès coupé immédiatement après désactivation ; transitions interdites en 409 ; ordre répété refusé ; action sur un producteur, un administrateur ou un identifiant absurde en 404 ; champ en trop refusé ; perte d'accès si la validation est retirée en base. Les protections principales ont été vérifiées par **mutation** (en les retirant volontairement, les tests échouent) |
| Authentification | inscription valide ; données invalides refusées ; champ `role` refusé ; unicité du téléphone (même avec d'autres séparateurs) ; connexion puis lecture du profil ; identifiants incorrects avec le même message ; tentative d'injection SQL refusée ; routes privées sans session refusées ; blocage après 5 échecs ; déconnexion ; compte désactivé ; session expirée ; jeton falsifié ; origine CORS non autorisée |
| Autorisations | un producteur ne lit ni le détail, ni l'image, ni les recommandations d'un autre ; historique limité à ses diagnostics ; identifiants d'URL malveillants ; impossibilité de modifier son rôle ; routes agent interdites au producteur et inversement ; l'agent ne voit pas les diagnostics « sains » ; l'agent n'a aucun droit d'écriture |
| Diagnostics et images | fichier non autorisé (415) ; faux fichier image (422) ; incohérence entre type annoncé et contenu ; image trop volumineuse (413) ; plafond d'envois (429) ; requête sans image (400) ; IA non configurée (503, rien d'enregistré) ; parcours complet avec nom de fichier généré ; la clé d'API n'apparaît jamais dans les réponses ; score sous le seuil → indéterminé ; réponse inutilisable → indéterminé ; erreur HTTP, lenteur, injoignabilité du fournisseur → état `error` ; échec d'enregistrement sans fichier orphelin ; analyses interrompues par un redémarrage repassées en `error` ; mode démonstration signalé et refusé en production |
| Recommandations | état vide ; brouillon et retirée jamais affichées ; fiche validée affichée avec source, date et précautions ; validation après coup ; aucune recommandation pour « sain » ou « indéterminé » ; retrait immédiat ; vue complète de l'agent ; un producteur ne peut pas forcer le filtre pour voir les brouillons |
| Gestion des fiches (administrateur) | routes réservées à l'administrateur (403 pour producteur et agent) ; création d'un brouillon invisible côté producteur ; publication refusée sans source ou sans date (`FICHE_INCOMPLETE`) ; création publiée avec maladie, catégorie et priorité ; modification des champs mais statut refusé par `PATCH` ; catégorie, priorité, maladie, titre, description et date invalides refusés ; transitions valider / retirer / brouillon avec 409 si impossible ; classement par spécificité puis priorité ; une fiche d'une autre maladie n'est jamais rattachée ; plafond de 6 conseils ; retrait immédiat ; conseils du tableau de bord (suspicion ou prévention) ; compteurs cohérents |
| Base de données | les 5 tables et seulement elles ; colonnes exigées ; clés étrangères ; unicité ; rôle limité à trois valeurs ; RESTRICT, CASCADE et SET NULL se comportent comme prévu ; CHECK d'une fiche validée ; priorité limitée à 1–3 ; catégorie limitée aux quatre valeurs ; une fiche liée à une maladie supprimée devient générale ; états et résultats limités aux valeurs prévues ; score entre 0 et 1 ; index présents ; requête d'historique |
| Tableaux de bord | tableaux vides sans alerte inventée ; indicateurs calculés sur les seuls diagnostics du producteur ; alertes de l'agent calculées sur 7 jours ; pagination |
| En-têtes | politique de sécurité stricte, avec `blob:` autorisé pour l'aperçu des images |

**Vérifications complémentaires effectuées à la main** (pas des tests automatisés) : compilation du frontend ; parcours dans un navigateur Chromium (connexion, aperçu, envoi d'une photo en mode démonstration, résultat, historique, accès refusé d'un producteur à la page agent, espace agent, affichage sur une largeur de 390 pixels) ; second parcours Chromium (19 vérifications) sur l'espace administrateur : demande d'inscription d'un agent, connexion refusée tant qu'elle est en attente, validation par l'administrateur puis connexion de l'agent, désactivation d'un agent connecté (session coupée aussitôt), accès à `/admin` refusé à un producteur et à un agent, affichage sur 390 pixels ; requêtes HTTP sur l'application en marche (isolation entre producteurs, refus d'un faux fichier, 403 sans en-tête de sécurité, refus du rôle à l'inscription, blocage après 5 échecs, absence d'en-tête CORS pour une origine inconnue, refus explicite en mode réel non configuré) ; sauvegarde et restauration de la base ; migration d'une base existante vers le schéma avec administrateur (exécutée deux fois, comptes conservés) ; parcours navigateur de l'administration (inscription d'un agent, refus de connexion, validation par l'administrateur, connexion de l'agent, désactivation avec confirmation, refus d'accès d'un producteur et d'un agent à `/admin`, affichage sur 390 pixels).

**Vérifications de l'interface refondue (Chrome, captures d'écran inspectées, 1440 px et 390 px)** : accueil producteur (indicateurs, dernier résultat, conseils personnalisés, diagnostics récents) ; page Recommandations (grille, filtres par catégorie) ; envoi d'une photo (zone de dépôt, conseils de prise de vue, barre de progression) ; résultat avec conseils classés, expliqués et sourcés ; page « Et maintenant ? » ; historique ; espace agent (alertes, diagnostics à suivre, fiches) ; espace administrateur (compteurs, recherche, filtres, lignes de fiche, formulaire) ; **formulaire de fiche testé de bout en bout** : saisie, choix « publier tout de suite », source et date, enregistrement, toast de confirmation, fiche rechargée avec le statut `validee`, puis suppression.

**Les tests ci-dessus portent sur l'application, pas sur la qualité du modèle.** La performance du modèle est mesurée séparément (section 22). Les 117 tests et les parcours dans le navigateur ont été faits avec un fournisseur simulé ou un modèle jouet sur de fausses images, jamais avec le modèle réel de l'étudiant.

## 14. Installation et exploitation (résumé)

Prérequis : Node.js 20+ et MySQL 8. Commandes principales (détail dans le README) : `npm install` dans `backend/` et `frontend/` ; copier `.env.example` en `.env` et renseigner la base, le secret de session et le mode de l'IA ; `npm run db:init -- --seed` ; deux terminaux avec `npm run dev` dans `backend/` puis `frontend/` ; ouvrir `http://localhost:5173`. Vérification : `http://localhost:4000/api/health` doit répondre `ok`. Création d'un agent : `npm run agent:create`. Tests : `npm test` dans `backend/`.

Mise en production (à la charge de l'étudiant ou de l'hébergeur) : `NODE_ENV=production`, `COOKIE_SECURE=true`, `TRUST_PROXY=true` derrière un proxy HTTPS, utilisateur MySQL dédié, pas de données de démonstration, stockage persistant et sauvegardé pour les images.

## 15. Fonctionnalités : terminées, incomplètes, non vérifiées

**Terminé et vérifié** : les 5 tables et leurs contraintes ; inscription, connexion, profil, session ; rôles et isolation des données ; envoi de photo avec aperçu et contrôles à deux niveaux ; suivi de l'analyse ; résultat prudent ; historique paginé et filtrable ; interface d'IA indépendante du fournisseur avec deux modes ; gestion des pannes du service d'IA ; **système de recommandation** (fiches liées à une maladie, catégories, priorités, sélection, classement, plafond, recalcul à chaque consultation) ; **écran d'administration des fiches** (rédaction, brouillon, publication avec source et date, modification, retrait, republication, recherche) ; conseils personnalisés du tableau de bord ; tableaux de bord calculés ; espace agent en lecture seule ; espace administrateur (validation des agents et gestion des fiches) ; interface refondue (navigation, indicateurs, cartes de conseil, squelettes, affichage téléphone) ; 15 pages responsives ; 117 tests serveur ; sauvegarde et restauration.

**Incomplet ou volontairement absent** : aucune validation du modèle sur des photos de terrain (la performance mesurée l'est sur un jeu public, section 22) ; aucune fiche de recommandation réelle (seules les fiches de démonstration sont fournies) ; pas de gestion des producteurs par l'administrateur ; pas de notification SMS ou e-mail à l'agent (les alertes sont celles du tableau de bord) ; pas de changement ni de récupération de mot de passe ; images sur le disque du serveur (pas de stockage cloud) ; limiteur de tentatives en mémoire (remis à zéro au redémarrage, non partagé entre plusieurs instances) ; analyse exécutée dans le processus de l'API (pas de file d'attente dédiée).

**Non vérifié** : branchement du modèle réel de l'étudiant sur l'application [à confirmer par l'étudiant : le branchement n'a pas été vu au moment de la rédaction] ; essai avec des photographies de cacaoyers prises au champ ; navigateurs autres que Chrome/Chromium ; vrais téléphones ; tests automatisés de l'interface (il n'y en a pas) ; déploiement HTTPS réel ; accessibilité complète (lecteurs d'écran, contrastes mesurés) ; tenue en charge.

## 16. Limites et perspectives

| Limite | Perspective |
|---|---|
| Modèle entraîné sur un seul jeu public, jamais testé sur des photos de terrain locales | Constituer un petit jeu de photos locales étiquetées par un agronome, ré-évaluer, puis ré-entraîner si besoin |
| Fuite partielle entre entraînement et test (section 22) | Découper par plant ou par ferme si l'information existe, sinon par groupes de photos proches |
| Aucune recommandation réelle | Faire rédiger les fiches d'après des références agronomiques fiables et les faire valider par un agronome |
| Le référentiel de conseils n'est alimenté que par l'administrateur | Ouvrir la rédaction aux agents (proposition de brouillon) avec validation par un administrateur, et ajouter un journal d'audit des décisions |
| Pas de gestion des producteurs | Écran administrateur de consultation et de désactivation des comptes producteurs |
| Faux négatifs non suivis par l'agent | Vérifier sur le terrain un échantillon de diagnostics « sains selon le modèle » |
| Pas de notification | Alertes par SMS ou e-mail pour les cas de suspicion |
| Mot de passe non modifiable ni récupérable | Ajouter ces fonctions |
| Stockage local, limiteur en mémoire, analyse dans l'API | Stockage cloud, limiteur partagé, file d'attente si la charge augmente |
| Producteurs sans smartphone ou sans connexion | Photographie et envoi par l'agent |
| Protection des données personnelles (téléphone, photos) : mesures techniques en place, cadre juridique non étudié | Étudier la réglementation applicable, le consentement et la durée de conservation |
| Interface vérifiée sur Chrome/Chromium uniquement, sans test automatisé d'interface | Ajouter des tests de bout en bout (Playwright) et vérifier les autres navigateurs |

## 17. Ce qu'il ne faut pas affirmer dans le rapport

- Que l'application « détecte » ou « diagnostique » le swollen shoot. Elle **signale une suspicion** à partir de la réponse d'un modèle dont les performances sont mesurées sur un jeu public (section 22), et pas au champ.
- Qu'un chiffre de la section 22 vaut pour le terrain, pour la Côte d'Ivoire ou pour d'autres téléphones : il vient d'un jeu de photos du Ghana et d'un test issu du même jeu. Citer « 93,8 % de précision » sans préciser est **interdit** : le chiffre à citer pour le swollen shoot est le rappel avec son intervalle (section 22.3). Le « 94 % » de l'étude citée en 9.4 est celui d'**autres chercheurs**.
- Que le modèle est « validé », « fiable » ou « prêt pour la production ». Que le score est une probabilité de maladie : il n'est pas calibré.
- Que les résultats et les captures du mode démonstration sont de vraies analyses : ils sont simulés (les captures de la section 18 le sont).
- Que COOPAGRI-AZA est une vraie coopérative, ou que des producteurs ou agents réels ont utilisé l'application. Aucun test utilisateur réel n'a eu lieu.
- Que des recommandations agronomiques, des doses ou des produits sont proposés. Aucun ne l'est.
- Que l'application a été testée sur des téléphones réels ou sous forte charge. (Elle a été vérifiée sous Windows 11 et MySQL 8.4.7, en mode démonstration ou avec un fournisseur simulé ; la largeur 390 px est simulée.)
- Que la sécurité est « totale » ou « garantie ». Dis que des mesures précises ont été mises en place et testées (section 10), et que le HTTPS et l'infrastructure dépendent de l'hébergement.
- Des résultats d'enquête, des statistiques de terrain, des pourcentages de gain ou de temps économisé. Rien de tel n'existe dans ce projet.

## 18. Éléments visuels disponibles pour le rapport

Dix captures d'écran sont fournies dans `docs/captures/`, réalisées sur les données de démonstration : les fiches de recommandation y portent la mention `[DÉMONSTRATION]` et les diagnostics sont des données de test (certains résultats proviennent du mode démonstration et sont alors signalés à l'écran). Les légendes doivent le préciser.

| Fichier | Contenu | Figure suggérée |
|---|---|---|
| `01-connexion.png` | Page de connexion (avec les comptes de démonstration) | Interface d'authentification |
| `02-tableau-de-bord-producteur.png` | Accueil du producteur : indicateurs, dernier résultat, conseils | Tableau de bord du producteur |
| `03-recommandations-producteur.png` | Page « Recommandations » : filtres par catégorie, fiches validées | Référentiel de recommandations |
| `04-nouveau-diagnostic.png` | Choix d'une photo (zone de dépôt, conseils de prise de vue) | Module de diagnostic |
| `05-diagnostic-recommandations.png` | Résultat avec conseils classés, expliqués et sourcés | Système de recommandation |
| `06-historique.png` | Historique et filtres par résultat | Historique |
| `07-admin-fiches.png` | Gestion des fiches : compteurs, recherche, lignes et actions | Administration des fiches |
| `08-admin-formulaire-fiche.png` | Formulaire de rédaction d'une fiche (maladie, catégorie, priorité, source, date) | Administration des fiches |
| `09-mobile-accueil.png` | Accueil du producteur sur téléphone (390 px) | Adaptation mobile |
| `10-mobile-recommandations.png` | Conseils sur téléphone | Adaptation mobile |

Diagrammes à produire à partir de ce document (l'étudiant ou ChatGPT peut les décrire, un outil de dessin les réalise) : architecture en trois couches (section 6) ; modèle de données avec les 5 tables et leurs clés (section 7) ; diagramme de cas d'utilisation (section 4) ; diagramme de séquence d'un diagnostic (section 5.2) ; diagramme d'états d'un diagnostic (`pending` → `processing` → `completed` ou `error`) ; diagramme de séquence du système de recommandation (analyse terminée → sélection des fiches validées applicables → classement → rattachement → affichage).

## 19. Ce que l'étudiant doit fournir lui-même

Balise ces éléments dans le rapport par « [à compléter par l'étudiant] » :

- le contexte, la problématique et les objectifs de recherche du mémoire ;
- la revue de littérature, le contexte agricole et les chiffres sur le swollen shoot, avec leurs sources ;
- la présentation (fictive et déclarée comme telle) de COOPAGRI-AZA ;
- toute enquête ou entretien, **réels** uniquement ;
- le choix de rendre compte de l'assistance de l'IA dans le développement, selon le règlement de l'établissement ;
- les remerciements, la conclusion générale et la bibliographie.

## 20. Plan de rapport suggéré et sections à utiliser

| Chapitre du rapport | Sections de ce dossier à utiliser |
|---|---|
| Introduction (contexte, problématique, objectifs) | 2 et 19 (le contexte vient de l'étudiant) |
| Analyse des besoins | 2, 4, 5 |
| Conception : architecture, modèle de données, sécurité | 6, 7, 10 |
| Réalisation : technologies, API, interfaces, module d'IA | 3, 6, 8, 9, 11, 12 |
| Tests et validation | 13 et 22 (22 pour la performance du modèle) |
| Résultats, limites et perspectives | 15, 16, 17 |
| Conclusion | 16 (et l'avis de l'étudiant) |
| Annexes : schéma SQL, routes, captures, installation | 7, 8, 14, 18 |

## 21. Glossaire court

**API** : ensemble d'adresses par lesquelles le navigateur demande des actions au serveur. **Frontend / backend** : la partie affichée à l'utilisateur / la partie serveur qui applique les règles. **Hachage** : transformation d'un mot de passe en empreinte non réversible. **JWT** : jeton signé contenant l'identifiant de l'utilisateur. **Cookie `httpOnly`** : petit jeton que le JavaScript de la page ne peut pas lire. **Clé étrangère** : champ qui renvoie vers une ligne d'une autre table. **Injection SQL** : texte piégé qui modifierait une requête ; évitée par les requêtes paramétrées. **CORS / CSRF** : mécanismes qui empêchent un site tiers d'agir au nom d'un utilisateur connecté. **Limitation de débit** : blocage de ceux qui font trop de demandes. **Score de confiance** : valeur brute fournie par un modèle, non calibrée, qui n'est pas une probabilité de maladie.

## 22. Module d'IA réel : entraînement et évaluation (ajout de novembre 2026)

**Provenance des chiffres.** Ils proviennent des sorties que l'étudiant a lui-même obtenues sur sa machine (carte NVIDIA GTX 1080) avec les scripts du dossier `ml/` et collées dans la conversation. Elles n'ont pas été rejouées par l'assistant, qui a seulement vérifié leur cohérence arithmétique. Les scripts ont été testés par l'assistant sur de **fausses** images uniquement.

### 22.1 Données
- Jeu : « KaraAgro AI Cocoa » (photos de cacaoyers au Ghana, annotées par boîtes ; trois classes : swollen shoot / CSSVD, anthracnose, sain). Source : Harvard Dataverse. [licence, référence et conditions d'utilisation à citer par l'étudiant, qui doit les lire ; l'assistant ne les a pas consultées]
- La copie téléchargée contient **3 157 photos** (dossiers `anthracnose_01`, `cssvd_01`, `healthy_01`), chacune avec un fichier `.xml`. (L'étude de la section 9.4 parle de 17 703 images : ce n'est pas le même nombre ; ne pas les confondre.)
- Les annotations sont des boîtes (détection d'objets) ; l'application a besoin d'**une étiquette par photo** : choix expliqué en 22.2.
- Exclusions : **23 photos** dont le dossier et le `.xml` se contredisent ; **46 photos** (23 paires) identiques mais classées dans deux dossiers différents. Total retenu : **3 088 photos**. 3 photos mêlent plusieurs classes (conservées). Aucune copie exacte n'a été retirée à l'intérieur d'un même dossier.
- Ces exclusions (2,2 %) retirent sans doute des cas ambigus : le test est un peu plus facile que le jeu complet.

### 22.2 Méthode
- Étiquette d'une photo : classes des objets du `.xml` (priorité swollen shoot > anthracnose > sain) ; à défaut, nom du dossier. C'est un **choix** de l'étudiant, à présenter comme tel.
- Découpage aléatoire reproductible (graine 42) : entraînement 2 472 photos (anthracnose 867, swollen shoot 833, sain 772), validation 308, test 308 (anthracnose 108, swollen shoot 104, sain 96). Un regroupement par nom de fichier avait été tenté : il n'a eu aucun effet (3 088 groupes pour 3 088 photos), le découpage est donc **photo par photo**.
- Modèle : réseau ResNet50 pré-entraîné sur ImageNet puis réentraîné sur ces photos (apprentissage par transfert), poids des classes, arrêt anticipé sur le F1 moyen de validation ; meilleure époque : 9. Version enregistrée : `resnet50-2026-11-05`.
- Règle de décision de l'application : score < 0,6 → « indéterminé » ; classe swollen shoot → « suspicion » ; classe sain → « aucun signe repéré » ; **anthracnose → « indéterminé »** (la version 1 ne couvre que le swollen shoot). Le seuil 0,6 était fixé **avant** l'évaluation.
- Le test n'a servi qu'à l'évaluation finale. [L'étudiant doit confirmer qu'il l'a lancée une seule fois.]

### 22.3 Résultats sur le jeu de test (308 photos jamais vues à l'entraînement)

Matrice de confusion (lignes = vérité) :

| vrai \ prédit | anthracnose | swollen shoot | sain |
|---|---|---|---|
| anthracnose (108) | 101 | 2 | 5 |
| swollen shoot (104) | 1 | 94 | 9 |
| sain (96) | 0 | 2 | 94 |

Exactitude globale : 93,8 % (IC 95 % : 91,2–96,4 %). Rappel par classe : anthracnose 93,5 %, swollen shoot 90,4 %, sain 97,9 %. Précision par classe : 99,0 %, 95,9 %, 87,0 %.

**Ce que l'application afficherait**, pour les 104 photos de swollen shoot : « suspicion » 91 (87,5 % ; IC 95 % : 79,8–93,3 %), « aucun signe repéré » 8 (7,7 %), « indéterminé » 5. Pour les 204 photos sans swollen shoot : « suspicion » 4 (**2,0 %** de fausses alertes ; IC 95 % : 0,5–3,9 %). Parmi 108 photos d'anthracnose, 5 seraient affichées « aucun signe repéré » : des plantes malades déclarées sans signe repéré.

### 22.4 Fuite entre entraînement et test (mesurée)
- Méthode : empreinte perceptuelle (256 bits) de chaque photo ; distance de Hamming entre chaque photo de test et toutes celles d'entraînement ; « proche » = 20 bits ou moins (un **choix**). L'étudiant a regardé les paires les plus proches : ce sont bien les mêmes photos.
- **46 photos de test sur 308 (14,9 %)** ont une jumelle proche dans l'entraînement.
- Mesures sur les **262 photos de test sans jumelle proche** (chiffres à privilégier) :
  - exactitude 93,1 % (IC 95 % : 90,1–95,8 %) ;
  - swollen shoot signalé « suspicion » : **86,2 % sur 87 photos (IC 95 % : 78,2–93,1 %)** ;
  - swollen shoot déclaré « aucun signe repéré » : 9,2 % ;
  - fausses alertes : 2,3 % sur 175 photos (IC 95 % : 0,6–4,6 %).
- Sur les 46 photos avec jumelle : exactitude 97,8 %, swollen shoot signalé 94,1 % (17 photos) : le modèle réussit mieux ce qu'il a déjà vu.
- Limite de cette mesure : elle ne détecte que des photos quasi identiques. Une même feuille ou un même plant photographié autrement n'est pas repéré, donc le test « sans jumelle » reste potentiellement optimiste.

### 22.5 Limites à reprendre (toutes)
1. Test issu du même jeu que l'entraînement ; fuite partielle mesurée en 22.4, fuite résiduelle possible.
2. Photos du Ghana (2021) ; aucune mesure sur d'autres régions, saisons ou téléphones.
3. Étiquettes déduites de boîtes ; 69 photos incohérentes exclues.
4. Intervalles larges (87 photos de swollen shoot dans le test propre).
5. Test quasi équilibré entre classes : la fréquence réelle du swollen shoot au champ est inconnue ; le taux de fausses alertes ne s'y transpose pas tel quel.
6. Le modèle répond toujours par l'une de ses trois classes : face à une photo qui n'est pas une feuille de cacaoyer, il donnera tout de même un résultat. Aucun contrôle « ceci n'est pas une feuille de cacaoyer » n'existe.
7. Le score n'est pas une probabilité calibrée.
8. L'anthracnose est classée « indéterminé » par conception, et 5 photos d'anthracnose sur 108 seraient affichées « aucun signe repéré ».
9. Aucune validation par un agronome ni sur des photos de terrain.

### 22.6 Formulation conseillée
« Sur 87 photos de swollen shoot mises de côté et sans quasi-copie dans l'entraînement, l'application en signale 86,2 % comme suspicion (IC 95 % : 78,2–93,1 %), avec 2,3 % de fausses alertes sur 175 autres photos. Ces résultats viennent d'un jeu de photos public (Ghana) et ne disent rien de la performance au champ. »

### 22.7 Scripts (dossier `ml/`)
`inspect_dataset.py` (inspection), `prepare_dataset.py` (étiquettes, doublons, découpage), `train.py`, `evaluate.py` (rapport avec intervalles de confiance), `check_leakage.py` (fuite), `serve.py` (service d'analyse local protégé par clé), `check_gpu.py`. Ils sont reproductibles : graine fixe, rapports écrits sur disque.
