# Architecture technique — COOPAGRI-AZA

COOPAGRI-AZA est un cas d'étude fictif, réalisé pour un mémoire. Ce document décrit comment l'application est construite et pourquoi. Il décrit le code qui existe dans ce dépôt ; ce qui n'est pas réalisé ou pas vérifié est listé dans le README (section « État du projet »).

## 1. Vue d'ensemble : trois couches

```
 Navigateur (smartphone ou ordinateur)
        │  HTTP(S), cookie de session httpOnly
        ▼
┌─────────────────────────────┐
│ 1. PRÉSENTATION             │  React + React Router (Vite)
│    frontend/                │  14 pages, navigation selon le rôle
└─────────────┬───────────────┘
              │  /api/...  (JSON, ou multipart pour la photo)
              ▼
┌─────────────────────────────┐        ┌───────────────────────────┐
│ 2. MÉTIER                   │ ─────▶ │ Service d'IA externe      │
│    backend/  Express        │  HTTP  │ (non configuré par défaut)│
│    auth, rôles, validation, │        └───────────────────────────┘
│    upload, aiService        │
└─────────────┬───────────────┘
              │  requêtes SQL paramétrées (mysql2)
              ▼
┌─────────────────────────────┐
│ 3. DONNÉES                  │  MySQL : 5 tables
│    database/ + uploads/     │  Images : dossier privé du serveur
└─────────────────────────────┘
```

En développement, Vite (port 5173) transmet les appels `/api` au backend (port 4000). Le navigateur ne parle donc qu'à une seule adresse : pas de souci de cookies ni de CORS. En production, le backend peut servir lui-même l'interface compilée (`SERVE_FRONTEND=true`), derrière un reverse proxy HTTPS.

## 2. Parcours d'un diagnostic

1. Le producteur se connecte. Le serveur dépose un cookie `httpOnly` contenant un jeton JWT (8 h par défaut).
2. Sur la page « Nouveau diagnostic », il choisit une photo. Le navigateur contrôle déjà le type et la taille, et affiche un aperçu.
3. `POST /api/diagnostics` reçoit l'image. Dans l'ordre : session valide → rôle PRODUCTEUR → plafond d'envois horaire → service d'IA utilisable ? (sinon `503` sans rien enregistrer) → type MIME et taille → **signature réelle du fichier** (les premiers octets doivent correspondre au type annoncé).
4. L'image est écrite sous un nom aléatoire (UUID) dans `backend/uploads/` (droits `0600`). Une ligne `diagnostic` est créée à l'état `pending`. Le serveur répond `202` tout de suite.
5. En arrière-plan, l'analyse passe l'état à `processing`, appelle `aiService`, puis enregistre `completed` (avec `resultat`, `score_confiance`, `version_modele`) ou `error`.
6. Le navigateur interroge l'état du diagnostic toutes les 1,5 s, puis toutes les 5 s si l'analyse dépasse une minute, **sans jamais abandonner** : l'écran se met à jour dès que le résultat arrive, sans rechargement, y compris au retour sur l'onglet (événement `visibilitychange`). Les réponses de l'API sont marquées `Cache-Control: no-store` : aucun état périmé n'est réutilisé. Un filet de sécurité d'affichage (ErrorBoundary) évite qu'une erreur d'interface ne laisse une page blanche.
7. Si le résultat est `suspicion_swollen_shoot`, le serveur rattache au diagnostic les fiches **validées** applicables (table `recommandation`). Il les classe par spécificité (fiche de la maladie avant conseil général), puis par priorité, et en affiche au plus six. Le rattachement est recalculé à chaque analyse **et** à chaque consultation : une fiche retirée disparaît aussitôt, une fiche validée après coup apparaît. Sinon : « Aucune recommandation validée n'est actuellement disponible ».
8. Au redémarrage du serveur, toute analyse restée à `pending` ou `processing` est repassée en `error` : rien ne reste bloqué indéfiniment.

## 3. Intégration de l'IA (`backend/src/services/ai/`)

| Fichier | Rôle |
|---|---|
| `aiService.js` | Seule porte d'entrée : `getAiStatus()` et `analyzeImage()`. Normalise toute réponse vers les trois résultats métier. |
| `genericHttpProvider.js` | Adaptateur HTTP : envoi multipart, délai d'attente, gestion des erreurs HTTP. Aucune URL, clé ou réponse codée en dur. |
| `demoProvider.js` | Résultats **simulés** (dérivés d'une empreinte du fichier, sans regarder l'image). |
| `aiErrors.js` | Erreurs typées (`IA_NON_CONFIGUREE`, `IA_DELAI_DEPASSE`, `IA_INJOIGNABLE`, `IA_ERREUR_HTTP`). |

**Deux modes séparés** (variable `AI_MODE`) :

- `real` (défaut) : appelle le service configuré. S'il manque `AI_API_URL`, `AI_API_KEY`, `AI_LABELS_SWOLLEN` ou `AI_LABELS_HEALTHY`, l'API répond `503 IA_NON_CONFIGUREE` avec un message clair. **Aucun résultat n'est inventé.**
- `demo` : résultats simulés, marqués `version_modele = 'demo-simulation'` en base, avec un bandeau et un badge « Simulation » à l'écran. Refusé au démarrage si `NODE_ENV=production` (sauf `AI_ALLOW_DEMO_IN_PRODUCTION=true`).

**Règles de normalisation** (`normalizeProviderResponse`) :

- réponse sans étiquette ou sans score valide (entre 0 et 1) → `indetermine` ;
- score inférieur à `AI_MIN_SCORE` (0,6 par défaut) → `indetermine` ;
- étiquette présente dans `AI_LABELS_SWOLLEN` → `suspicion_swollen_shoot` ;
- étiquette présente dans `AI_LABELS_HEALTHY` → `sain_selon_modele` ;
- toute autre étiquette (autre maladie, classe imprévue) → `indetermine`.

Le score est conservé tel que reçu et présenté comme « valeur brute non calibrée ». Le seuil de prudence n'est pas une probabilité de maladie.

**Contrat attendu du fournisseur** (à adapter dans `genericHttpProvider.js` si besoin) : `POST AI_API_URL`, `multipart/form-data`, champ fichier `AI_IMAGE_FIELD`, en-tête `Authorization: Bearer <clé>` ; réponse JSON `{ "label": "...", "score": 0.0-1.0, "model_version": "..." }`.

Changer de fournisseur ne touche que `genericHttpProvider.js` et les variables d'environnement.

## 4. Base de données (5 tables du mémoire)

Fichier : `database/schema.sql`.

| Table | Rôle | Points d'attention |
|---|---|---|
| `utilisateur` | Comptes | `telephone` unique ; `email` unique mais nullable ; `role` ∈ PRODUCTEUR, AGENT, ADMIN ; mot de passe haché (bcrypt) |
| `maladie` | Référentiel | Version 1 : swollen shoot ; d'autres maladies pourront s'ajouter |
| `traitement` | Fiches de recommandation | `id_maladie` (NULL = conseil général), `categorie`, `priorite` (1 à 3) ; contrainte `CHECK` : une fiche `validee` exige une source **et** une date de validation |
| `diagnostic` | Un envoi de photo | `etat_traitement` (technique) et `resultat` (métier) sont deux colonnes distinctes ; `resultat` reste NULL tant qu'il n'y a pas de résultat |
| `recommandation` | Lien diagnostic ↔ fiche | Unique par (diagnostic, fiche) ; `ordre_affichage` recalculé à chaque consultation |

**Règles de suppression et de mise à jour**

| Relation | Règle | Raison |
|---|---|---|
| utilisateur → diagnostic | `RESTRICT` | On ne supprime pas un compte qui a un historique ; on le désactive (`actif = 0`) |
| maladie → diagnostic | `SET NULL` | Retirer une maladie du référentiel ne détruit pas l'historique |
| maladie → traitement | `SET NULL` | Une fiche rattachée à une maladie retirée du référentiel devient un conseil général |
| diagnostic → recommandation | `CASCADE` | Une recommandation n'a pas de sens sans son diagnostic |
| traitement → recommandation | `RESTRICT` | Une fiche déjà affichée n'est pas supprimée ; on la passe à `retiree` |
| mises à jour de clés | `CASCADE` | Les clés sont auto-incrémentées, donc stables |

**Index** : `(id_utilisateur, date_heure)` pour l'historique, `(resultat, etat_traitement)` pour l'espace agent, `(id_maladie, statut_validation)` pour la sélection des conseils, plus les index des clés étrangères et des colonnes `role` et `statut_validation`.

**Aucune table supplémentaire** n'a été ajoutée : le système de recommandation s'appuie sur les cinq tables du mémoire. Le schéma a seulement été enrichi (colonnes `id_maladie`, `categorie`, `priorite`, `date_creation`, `date_modification` sur `traitement`), avec une migration sans perte de données (`npm run db:migrate`).

## 4 bis. Système de recommandation

1. **Rédaction.** L'administrateur crée une fiche : titre, contenu, précautions, catégorie (`prevention`, `surveillance`, `action`, `information`), priorité (1 à 3) et, facultativement, la maladie visée.
2. **Validation.** Une fiche n'est proposée aux producteurs que si elle est `validee`. La validation exige une source de référence et une date : la contrainte est vérifiée par le serveur **et** par la base (`CHECK`). Retirer une fiche la fait disparaître immédiatement de tous les diagnostics, sans effacer l'historique.
3. **Sélection.** À la fin d'une analyse « suspicion », `diagnosticService.selectApplicableFiches()` retient les fiches validées dont la maladie correspond à celle du diagnostic, plus les conseils généraux (`id_maladie IS NULL`).
4. **Classement.** Spécificité d'abord, puis priorité décroissante, puis ancienneté (ordre stable). Le nombre de conseils est plafonné à `MAX_RECOMMANDATIONS` (6) pour rester lisible sur un téléphone.
5. **Synchronisation.** `ensureRecommendations()` aligne la table `recommandation` sur cette sélection : insertion des nouvelles fiches, retrait de celles qui ne sont plus pertinentes, réécriture de `ordre_affichage`. Elle est appelée après l'analyse et à chaque consultation du diagnostic.
6. **Explication.** Chaque conseil est accompagné de son origine (« conseil propre à la maladie X » ou « conseil général »), de sa catégorie, de sa priorité, de sa source et de sa date de validation : le producteur peut juger sur quoi repose le conseil.

## 5. Sécurité : qui fait quoi

### Dans le code
- Mots de passe hachés avec bcrypt ; même message d'erreur et même temps de calcul que le numéro existe ou non.
- Cookie `httpOnly`, `SameSite=Lax`, `Secure` en production. L'utilisateur est relu en base à chaque requête : un compte désactivé perd sa session immédiatement.
- Rôle jamais lu dans une requête : l'inscription publique crée un PRODUCTEUR ; l'inscription agent (`/auth/register-agent`) crée un AGENT « en_attente » sans ouvrir de session ; les schémas de validation (zod `.strict()`) refusent tout champ inattendu comme `role`. Le rôle ADMIN n'a aucune inscription publique (`npm run admin:create`).
- Validation des agents : seul un ADMIN peut valider, refuser, désactiver ou réactiver un compte AGENT (`PATCH /admin/agents/:id`). Chaque décision est un `UPDATE` conditionnel unique (pas de double application) et laisse une trace dans `utilisateur` (`statut_validation`, `date_decision`, `decide_par`). L'administrateur gère des comptes **et** le référentiel des fiches de recommandation : il n'a accès ni aux diagnostics ni aux photos (moindre privilège).
- Isolation des données : toutes les requêtes d'un producteur filtrent sur l'identifiant lu **dans la session**. Le diagnostic d'un autre est traité comme inexistant (`404`), pour ne pas révéler son existence.
- Requêtes SQL paramétrées partout.
- Limites : 5 échecs de connexion / 15 min par numéro (`429`), 100 requêtes d'authentification / 15 min par IP, 20 envois d'images / heure par utilisateur, 5 demandes d'inscription d'agent acceptées / heure par IP.
- Images : type MIME, taille, signature réelle ; nom généré par le serveur ; aucun dossier statique public ; accès par route authentifiée (`Cache-Control: private, no-store`).
- En-têtes `helmet` (CSP stricte, avec `blob:` pour l'aperçu des images), CORS limité à `FRONTEND_ORIGIN`, en-tête `X-Requested-With` obligatoire sur les requêtes qui modifient des données (défense CSRF complémentaire).
- Journaux JSON sans mot de passe, jeton ni clé d'API.
- Le serveur refuse de démarrer si `JWT_SECRET` est trop court, ou, en production, si `COOKIE_SECURE` n'est pas `true`.

### Qui dépend de l'hébergeur
- **HTTPS** (certificat, redirection HTTP → HTTPS) : à fournir par le reverse proxy ou l'hébergeur (nginx, Caddy, plateforme). Le code se contente d'exiger `COOKIE_SECURE=true` et d'accepter `TRUST_PROXY=true`.
- Pare-feu, accès réseau à MySQL, mises à jour du système : hébergeur.
- Sauvegardes automatiques planifiées et stockage hors du serveur : hébergeur ou administrateur (la procédure manuelle est dans le README).
- Chiffrement du disque où se trouvent les images : hébergeur.

## 6. Rôles et droits

| | Producteur | Agent | Administrateur |
|---|---|---|---|
| S'inscrire seul | Oui | Non : demande à valider par un administrateur | Non (ligne de commande) |
| Envoyer une photo, voir son historique | Oui, les siens uniquement | Non | Non |
| Tableau de bord | Ses propres chiffres | Alertes et totaux « à suivre » | Compteurs de comptes et de fiches |
| Diagnostics des autres | Jamais | Lecture seule des diagnostics « à suivre » (suspicion, indéterminé, échec) | Jamais |
| Fiches de recommandation | Validées uniquement | Toutes, avec source, statut et date de validation | Rédaction, validation, retrait |
| Gestion des comptes | Non | Non | Comptes AGENT uniquement |

Les diagnostics « sains selon le modèle » ne sont pas exposés à l'agent. L'administrateur ne voit ni les diagnostics ni les photos : ses pouvoirs portent sur les comptes des agents et sur le contenu du référentiel.

## 7. Dépendances principales

Backend : `express`, `mysql2`, `bcryptjs`, `jsonwebtoken`, `cookie-parser`, `helmet`, `cors`, `express-rate-limit`, `multer`, `zod`, `dotenv` ; test : `supertest` avec le lanceur de tests intégré à Node.

Frontend : `react`, `react-dom`, `react-router-dom`, `lucide-react` (icônes), `@fontsource/atkinson-hyperlegible` (police lisible, embarquée : aucune requête vers un service externe) ; construction : `vite`.

Choix de `bcryptjs` (JavaScript pur) plutôt que `bcrypt` ou Argon2 : aucune compilation native, donc aucune installation de Visual Studio sous Windows. Le prix est une vitesse de hachage un peu plus faible, sans conséquence à cette échelle.

## 8. Organisation des dossiers

```
coopagri-aza/
├─ frontend/src/{components,pages,layouts,services,hooks,utils,styles}
├─ backend/
│  ├─ src/{config,controllers,middlewares,routes,services,validators,utils}
│  ├─ src/services/ai/        (interface IA indépendante du fournisseur)
│  ├─ tests/                  (117 tests automatisés)
│  └─ uploads/                (images privées, non versionnées)
├─ database/{schema.sql,seed.sql}
└─ docs/{ARCHITECTURE.md,API.md}
```

Référence détaillée des routes : [API.md](API.md).
