# COOPAGRI-AZA — diagnostic du swollen shoot du cacaoyer par photographie

Application web réalisée pour le mémoire **« Conception et réalisation d'une application web de diagnostic des maladies du cacaoyer par IA : cas de COOPAGRI-AZA »**.

> **COOPAGRI-AZA est un cas d'étude fictif.** Aucune donnée de ce projet ne provient d'une vraie coopérative. Les comptes et fiches de démonstration sont inventés et ne doivent jamais servir de conseil agronomique.

> **Aucun modèle d'IA n'est fourni dans ce dépôt** (le dossier `ml/` contient les scripts pour en entraîner, évaluer et servir un ; voir `ml/README.md`). L'application est prête à en recevoir un (voir [§ 6](#6-brancher-un-service-dia)), mais tant qu'il n'est pas configuré, le mode réel refuse d'analyser et le dit clairement. Le mode démonstration, lui, produit des résultats **simulés** qui ne regardent pas l'image.

Documents associés : [architecture](docs/ARCHITECTURE.md) · [référence de l'API](docs/API.md) · [captures d'écran](docs/captures/).

---

## 1. Ce que fait l'application

- **Producteur** : s'inscrit, se connecte, envoie une photo de son plant, suit l'analyse, consulte le résultat, les fiches de recommandation validées et son historique.
- **Agent** : voit les diagnostics qui demandent un suivi (suspicion, indéterminé, échec technique), leurs détails, et toutes les fiches agronomiques avec leur source et leur statut de validation. Lecture seule.
- **Administrateur** : valide, refuse ou désactive les comptes des agents, et **tient le référentiel des recommandations** (rédiger, publier avec source et date, retirer). Il ne voit ni les diagnostics ni les photos des producteurs.
- Un résultat est toujours présenté comme une **indication automatique**, jamais comme un diagnostic définitif. Trois résultats possibles : `sain_selon_modele`, `suspicion_swollen_shoot`, `indetermine`.

## 2. Ce qu'il faut installer (Windows)

| Logiciel | Version | Où le trouver |
|---|---|---|
| Node.js (avec npm) | 20 ou plus récent, version « LTS » | nodejs.org |
| MySQL Community Server | 8.x | dev.mysql.com/downloads/mysql |

Pendant l'installation de MySQL, retenez le mot de passe de l'utilisateur `root` : vous en aurez besoin. Gardez le port par défaut (3306). Un navigateur récent (Chrome, Edge, Firefox) suffit pour utiliser l'application.

Vérifiez dans un terminal PowerShell (menu Démarrer → « PowerShell ») :

```powershell
node -v
npm -v
```

Les deux commandes doivent afficher un numéro de version. Si Windows répond que la commande est introuvable, fermez et rouvrez le terminal ; sinon réinstallez Node.js.

## 3. Installation pas à pas

Ouvrez **un premier terminal** dans le dossier du projet (`coopagri-aza`).

### 3.1 Installer les dépendances

```powershell
cd backend
npm install
cd ..\frontend
npm install
cd ..
```

### 3.2 Configurer le backend

```powershell
cd backend
copy .env.example .env
notepad .env
```

Dans le fichier `.env` qui s'ouvre, modifiez au minimum :

| Variable | À mettre |
|---|---|
| `DB_USER` | `root` (ou l'utilisateur MySQL que vous avez créé) |
| `DB_PASSWORD` | le mot de passe MySQL |
| `JWT_SECRET` | une longue chaîne aléatoire (32 caractères minimum), voir ci-dessous |
| `AI_MODE` | `demo` pour essayer l'interface sans IA (résultats simulés), sinon laissez `real` |

Pour fabriquer un `JWT_SECRET` :

```powershell
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Copiez le résultat après `JWT_SECRET=`. **Ne partagez jamais le fichier `.env`** (il est exclu de Git par `.gitignore`).

### 3.3 Créer la base de données

Toujours dans `backend` :

```powershell
npm run db:init -- --seed
```

Cette commande crée la base `coopagri_aza`, ses cinq tables, et charge les données de démonstration. Elle n'exige pas que la commande `mysql` soit dans votre PATH. Sans `--seed`, vous obtenez une base vide (sans le référentiel « Swollen shoot du cacaoyer » : dans ce cas, ajoutez-le, ou chargez la démo).

Le script SQL complet est aussi disponible dans `database/schema.sql` si vous préférez l'exécuter vous-même dans MySQL Workbench.

### 3.4 Démarrer les deux serveurs

**Terminal 1 — l'API** (dossier `backend`) :

```powershell
npm run dev
```

Vous devez voir « API COOPAGRI-AZA démarrée : http://localhost:4000 » puis une ligne qui indique l'état de l'IA.

**Terminal 2 — l'interface** (ouvrez un second terminal, dossier `frontend`) :

```powershell
npm run dev
```

Ouvrez ensuite **http://localhost:5173** dans le navigateur.

### 3.5 Vérifier que tout communique

1. Ouvrez http://localhost:4000/api/health : la réponse doit être `{"data":{"status":"ok","database":"ok"}}`. Cela prouve que l'API tourne et joint MySQL.
2. Sur http://localhost:5173, connectez-vous avec un compte de démonstration. Si le tableau de bord s'affiche, l'interface parle bien à l'API.

Si `database` vaut une erreur ou si l'API ne démarre pas : voir [§ 10 Dépannage](#10-dépannage).

## 4. Comptes de démonstration

Chargés par `npm run db:init -- --seed`. Mot de passe commun : `Demo#2026`.

| Rôle | Téléphone | Usage |
|---|---|---|
| Producteur | `0100000001` | Parcours complet du producteur |
| Producteur | `0100000003` | Vérifier qu'un producteur ne voit pas les diagnostics d'un autre |
| Agent | `0100000002` | Espace agent |
| Agent en attente | `0100000004` | S'inscrire comme agent puis voir le refus de connexion ; à valider depuis le compte administrateur |
| Administrateur | `0100000009` | Valider, refuser, désactiver les comptes des agents |

**Ne chargez jamais ces comptes en production** (le script le refuse si `NODE_ENV=production`).

### Administrateur et validation des agents

Trois rôles existent : **producteur**, **agent** et **administrateur**.

- **Producteur** : s'inscrit seul (`/inscription`) et peut se connecter tout de suite.
- **Agent** : s'inscrit sur `/inscription-agent`. Son compte reste **en attente** : il ne peut pas se connecter (message « en attente de validation ») tant qu'un administrateur ne l'a pas **validé**. L'administrateur peut aussi refuser une demande, désactiver un agent (accès coupé immédiatement) ou le réactiver.
- **Administrateur** : n'a **aucune inscription publique**. Le premier se crée en ligne de commande, puis il gère les agents sur `/admin`. Il ne voit ni les diagnostics ni les photos des producteurs.

Créer l'administrateur (à faire une fois, dans `backend\`) :

```
npm run admin:create -- "Nom Prénom" 0102030405 "UnMotDePasse1"
```

Créer directement un agent déjà validé (sans passer par la demande) :

```
npm run agent:create -- "Nom Prénom" 0102030405 "UnMotDePasse1"
```

Le mot de passe saisi ainsi reste dans l'historique du terminal : utilisez un mot de passe provisoire à changer.

### Mettre à jour une base déjà créée (migration)

Si votre base existait avant l'ajout de l'administrateur **ou du système de recommandation**, lancez **une fois** dans `backend\` :

```
npm run db:migrate
```

Le script ajoute ce qui manque (rôle ADMIN, 3 colonnes sur `utilisateur`, 5 colonnes de recommandation sur `traitement` : maladie visée, catégorie, priorité, dates) sans toucher aux données : tous les comptes et toutes les fiches existants restent utilisables. Il peut être relancé sans risque. Une nouvelle installation (`npm run db:init`) n'en a pas besoin.

## 5. Essayer le parcours en mode démonstration

1. Dans `backend\.env`, mettez `AI_MODE=demo`, puis relancez l'API (Ctrl+C, puis `npm run dev`).
2. Connectez-vous en producteur (`0100000001`), cliquez sur « Nouveau diagnostic », choisissez n'importe quelle image JPEG, PNG ou WebP.
3. Le résultat s'affiche avec un bandeau jaune « Mode démonstration : résultat simulé » et un badge « Simulation » partout où il apparaît (historique, tableau de bord, espace agent).
4. Connectez-vous ensuite en agent (`0100000002`) : le diagnostic « suspicion » ou « indéterminé » apparaît dans les alertes.
5. Connectez-vous enfin en administrateur (`0100000009`) : l'écran **Recommandations** (`/admin/fiches`) permet de créer, publier, modifier et retirer les fiches. Repassez ensuite en producteur pour voir les conseils apparaître dans le résultat du diagnostic.

Le mode démonstration choisit un résultat à partir d'une empreinte du fichier : **il n'analyse pas la photo**. La même image donne toujours le même résultat. Il est refusé au démarrage si `NODE_ENV=production`.

Le mode réel sans IA configurée, lui, répond : « Le service d'analyse par intelligence artificielle n'est pas encore configuré. Aucun diagnostic ne peut être lancé pour le moment. » et n'enregistre rien.

## 6. Brancher un service d'IA

### 6.1 État de la recherche de fournisseur (octobre 2026)

Le cahier des charges demande de ne choisir un fournisseur qu'après avoir vérifié qu'il sait réellement reconnaître le swollen shoot. Voici ce qui a été constaté, et ce qui ne l'a pas été :

- **Plantix (Crop Health API)** : API REST commerciale. Sa page publique ne mentionne **ni le cacaoyer ni le swollen shoot** ; elle annonce 57 cultures sans les lister, et un accès par demande de démonstration (pas d'inscription directe, pas de tarif publié). Rien ne permet donc de dire qu'elle convient. À confirmer par écrit auprès du fournisseur avant tout choix.
- **Recherche académique** : l'étude [*Image Classification for CSSVD Detection in Cacao Plants*](https://arxiv.org/html/2405.04535v1) fine-tune VGG16, ResNet50 et ViT sur le jeu de données public KaraAgroAI (17 703 images : anthracnose, swollen shoot, sain). Elle rapporte pour ResNet50 environ 94 % d'exactitude sur son propre jeu de test. Mais elle ne publie ni code ni poids de modèle, et ces chiffres ne disent rien de la performance sur des photos prises par des producteurs sur le terrain.
- **Modèle hébergé sur Roboflow Universe** (« cssvd ») : existe, non évalué ici.

**Conclusion honnête : aucun service prêt à l'emploi n'a été vérifié comme capable de détecter le swollen shoot.** La voie réaliste pour le mémoire est d'entraîner et de faire évaluer un modèle sur le jeu de données public, puis de l'exposer derrière une petite API HTTP respectant le contrat ci-dessous. Ce travail d'entraînement et d'évaluation n'est pas fait dans ce dépôt. Aucune performance de diagnostic n'est revendiquée.

### 6.2 Contrat attendu par l'application

Le fichier `backend/src/services/ai/genericHttpProvider.js` appelle le service ainsi :

- **Requête** : `POST` sur `AI_API_URL`, `multipart/form-data`, champ fichier `AI_IMAGE_FIELD` (par défaut `image`), en-tête `Authorization: Bearer <AI_API_KEY>`.
- **Réponse** JSON : `{ "label": "swollen_shoot", "score": 0.87, "model_version": "v1" }` (`model_version` facultatif).

Si votre fournisseur utilise un autre format, c'est le seul fichier à adapter.

### 6.3 Variables à renseigner

Dans `backend\.env` (avec `AI_MODE=real`) :

| Variable | Exemple de forme | Remarque |
|---|---|---|
| `AI_PROVIDER` | `mon-modele` | Nom affiché dans les journaux |
| `AI_API_URL` | adresse fournie par le prestataire | Jamais d'adresse inventée |
| `AI_API_KEY` | clé secrète | Reste côté serveur ; n'apparaît dans aucune réponse de l'API |
| `AI_MODEL_VERSION` | `v1` | Utilisée si le service ne renvoie pas de version |
| `AI_LABELS_SWOLLEN` | `swollen_shoot` | Étiquettes qui signifient « suspicion » (séparées par des virgules) |
| `AI_LABELS_HEALTHY` | `healthy` | Étiquettes qui signifient « sain selon le modèle » |
| `AI_MIN_SCORE` | `0.6` | En dessous, le résultat devient « indéterminé » |
| `AI_TIMEOUT_MS` | `20000` | Délai d'attente |

Toute autre étiquette reçue (une autre maladie, par exemple) devient « indéterminé ». Le score est affiché comme une valeur brute non calibrée, jamais comme une probabilité de maladie.

Au démarrage, l'API indique les variables manquantes si l'IA n'est pas configurée.

## 7. Système de recommandation

### 7.1 Ce que voit le producteur

À la fin d'une analyse « suspicion de swollen shoot », le producteur reçoit des **fiches de recommandation** classées :

1. d'abord celles qui concernent **la maladie détectée**, puis les **conseils généraux** ;
2. à spécificité égale, par **priorité** (3 = prioritaire, 2 = important, 1 = à connaître) ;
3. six conseils au maximum, pour rester lisible sur un téléphone.

Chaque fiche affiche sa **catégorie** (« Que faire », « Surveillance », « Prévention », « Pour comprendre »), sa **source**, sa **date de validation** et une phrase qui explique **pourquoi** elle est proposée. Le tableau de bord rappelle les conseils du dernier diagnostic concerné ; la page « Recommandations » rassemble toutes les fiches validées.

Une fiche n'est affichée à un producteur que si :
1. son statut est `validee` (la base impose alors une source **et** une date de validation) ;
2. le diagnostic est terminé ;
3. le résultat est `suspicion_swollen_shoot` ;
4. la fiche vise cette maladie, ou est un conseil général (`id_maladie` nul).

Le rattachement est recalculé à chaque analyse **et** à chaque consultation : une fiche retirée disparaît immédiatement, une fiche validée après coup apparaît à la prochaine ouverture du diagnostic.

### 7.2 Gérer les fiches (administrateur)

Connectez-vous en administrateur (`0100000009`) puis ouvrez **Recommandations** (`/admin/fiches`). L'écran permet de :

- **rédiger** une fiche : titre, contenu, précautions, catégorie, priorité, maladie visée (ou « conseil général ») ;
- la **garder en brouillon** (invisible pour les producteurs) ou la **publier** (source et date obligatoires) ;
- la **modifier**, la **retirer** (elle disparaît aussitôt partout) ou la **republier**.

La page indique en permanence combien de fiches sont publiées, en brouillon ou retirées, et rappelle la règle de classement.

### 7.3 Contenu fourni dans ce dépôt

**Aucune recommandation réelle n'est fournie, volontairement** : le projet n'invente ni traitement, ni dose, ni produit. Les quatre fiches validées du jeu de démonstration sont marquées `[DÉMONSTRATION]` et ne contiennent que des consignes de suivi et de recours à un professionnel ; la fiche au statut `brouillon` sert à vérifier qu'une fiche non validée reste invisible.

**Ne vous appuyez jamais sur ces textes pour traiter un plant.** Une fiche réelle s'ajoute à partir d'une référence agronomique fiable, après relecture par une personne compétente, de préférence depuis l'écran d'administration — ou directement en base :

```sql
INSERT INTO traitement (id_maladie, titre, description, precautions, categorie, priorite,
                        source_reference, date_validation, statut_validation)
VALUES (NULL, '<titre>', '<texte issu de la source>', '<précautions>', 'action', 2,
        '<référence complète>', '2026-11-01', 'validee');
```

`id_maladie` peut être trouvé avec `SELECT id_maladie, nom FROM maladie;` (NULL = conseil général). Une fiche passée à `retiree` disparaît immédiatement de l'affichage.

## 8. Tests

Les tests automatisés se trouvent dans `backend/tests/` (117 tests : authentification, autorisations, envoi d'images, comportement face à un service d'IA défaillant, système de recommandation — classement, plafond, validation, retrait —, contraintes de la base, tableaux de bord).

```powershell
cd backend
npm test
```

- Ils utilisent une base séparée, `<DB_NAME>_test` (donc `coopagri_aza_test`), créée automatiquement : **vos données de développement ne sont pas touchées**. L'utilisateur MySQL du `.env` doit donc avoir le droit de créer une base.
- Le service d'IA est simulé par un petit serveur local de test (réponses valides, invalides, lentes, en erreur, injoignable) ; aucun vrai fournisseur n'est appelé.
- Aucune interface n'est testée automatiquement (voir « État du projet »).

### Ce qui a été exécuté lors de la dernière vérification

Sur **Windows 11**, avec **MySQL 8.4.7** et **Node 26** :
- `npm test` : **117 tests réussis sur 117** (dont 17 pour le système de recommandation : gestion des fiches, classement par maladie et priorité, plafond de 6 conseils, retrait immédiat, conseils du tableau de bord).
- Compilation du frontend (`npm run build`) : réussie.
- Migration `npm run db:migrate` exécutée sur une base déjà remplie : colonnes ajoutées, 5 comptes et 1 fiche conservés, script relancé sans effet.
- Parcours réel dans Chrome, **captures d'écran inspectées** en 1440 px et 390 px de large : connexion, accueil producteur (conseils personnalisés), page Recommandations (grille, filtres par catégorie), envoi d'une photo, résultat avec conseils classés et expliqués, historique, espace administrateur (comptes agents et fiches), formulaire de fiche.
- **Analyse réelle avec le modèle local de l'étudiant** : envoi d'une photo, affichage immédiat de « Analyse en cours… » puis du résultat **sans recharger la page** (suivi automatique toutes les 1,5 s, puis toutes les 5 s si l'analyse dure).
- Formulaire de fiche testé de bout en bout dans le navigateur : création publiée avec source et date, toast de confirmation, fiche visible côté administrateur avec le statut `validee`.
- Contrôles par requêtes HTTP : isolation entre deux producteurs (404 sur le diagnostic, l'image et les recommandations d'un autre), refus d'un faux fichier image, accès direct aux images impossible hors route authentifiée, `403` sans en-tête de sécurité, refus du `role` à l'inscription, `429` après 5 échecs de connexion, aucun en-tête CORS pour une origine inconnue, `503` explicite en mode réel non configuré.

Vérification antérieure (Linux, MariaDB 10.11, Node 22) : 99 tests réussis, sauvegarde puis restauration de la base dans une base vide (mêmes nombres de lignes, 4 clés étrangères retrouvées).

## 9. Sauvegarde et restauration de la base

Les images ne sont pas dans la base : sauvegardez aussi le dossier `backend\uploads`.

**Sauvegarde** (dans `cmd` ou PowerShell ; adaptez le chemin de MySQL si la commande est introuvable, souvent `C:\Program Files\MySQL\MySQL Server 8.0\bin`) :

```powershell
mysqldump -u root -p --single-transaction --result-file=sauvegarde.sql coopagri_aza
```

`--result-file` évite un piège de PowerShell 5, dont l'opérateur `>` écrit en UTF-16 et abîme le fichier.

**Restauration** dans une base vide :

```powershell
mysql -u root -p -e "CREATE DATABASE coopagri_aza_restauration CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
mysql -u root -p coopagri_aza_restauration -e "source sauvegarde.sql"
```

Restaurez toujours d'abord dans une base de test, comparez les nombres de lignes, puis seulement remplacez la base réelle.

*Vérifié sur Linux/MariaDB avec `mariadb-dump`. Les commandes Windows ci-dessus n'ont pas été exécutées sous Windows.*

## 10. Dépannage

| Symptôme | Cause probable et remède |
|---|---|
| `Impossible de se connecter à MySQL` au démarrage | MySQL n'est pas démarré (services Windows → MySQL), ou `DB_USER` / `DB_PASSWORD` du `.env` sont faux, ou la base n'existe pas (`npm run db:init`). |
| `Configuration invalide : JWT_SECRET ...` | Le secret est absent ou fait moins de 32 caractères. |
| L'interface affiche une erreur réseau | L'API (terminal 1) n'est pas démarrée, ou le port 4000 est pris. |
| Connexion refusée alors que le mot de passe est bon | Après 5 échecs, le numéro est bloqué 15 minutes. Patientez, ou redémarrez l'API (le compteur est en mémoire). |
| « Service d'analyse non configuré » | Normal en mode réel sans fournisseur. Utilisez `AI_MODE=demo` pour tester l'interface. |
| `EADDRINUSE` | Le port est déjà utilisé : fermez l'ancien terminal ou changez `PORT`. |
| Image refusée | Formats acceptés : JPEG, PNG, WebP ; 5 Mo maximum (`MAX_UPLOAD_MB`). Le contenu réel du fichier est contrôlé, pas seulement son extension. |

## 11. Passage en production

Dans le code (déjà fait) : le serveur refuse de démarrer en production si le mode démonstration est actif ou si `COOKIE_SECURE` n'est pas `true`.

À faire par vous ou l'hébergeur :
1. Mettre `NODE_ENV=production`, `COOKIE_SECURE=true`, `TRUST_PROXY=true` (derrière un reverse proxy), `FRONTEND_ORIGIN=https://votre-domaine`.
2. Construire l'interface (`cd frontend && npm run build`) et mettre `SERVE_FRONTEND=true` pour que l'API la serve, ou la publier séparément.
3. Placer un reverse proxy **HTTPS** devant l'API (nginx, Caddy ou la plateforme d'hébergement). Le certificat, la redirection HTTP → HTTPS, le pare-feu et les sauvegardes automatiques ne sont pas gérés par le code.
4. Créer un utilisateur MySQL dédié, aux droits limités à la base `coopagri_aza`, plutôt que `root`.
5. Ne **pas** charger `seed.sql`.
6. Prévoir un stockage persistant et sauvegardé pour `backend/uploads`.

## 12. État du projet

### Terminé et vérifié (voir § 8)
- Cinq tables du mémoire, contraintes, index, règles de suppression ; script de création et données de démonstration.
- Inscription, connexion, déconnexion, profil ; rôles, isolation des diagnostics, limitation de débit, contrôle des images.
- Envoi de photo avec aperçu, suivi de l'analyse, résultat, historique paginé et filtrable, détail.
- Interface d'intégration de l'IA indépendante du fournisseur ; modes réel et démonstration séparés ; gestion des délais, erreurs HTTP, réponses invalides.
- **Système de recommandation** : fiches rattachables à une maladie, catégories, priorités, sélection et classement automatiques, plafond de 6 conseils, recalcul à chaque consultation.
- **Écran d'administration des fiches** : rédaction, brouillon, publication avec source et date obligatoires, modification, retrait, republication, recherche et filtres, compteurs.
- Conseils personnalisés sur le tableau de bord du producteur (dernier diagnostic concerné, sinon prévention générale).
- Tableaux de bord producteur, agent et administrateur calculés à partir de la base ; espace agent en lecture seule.
- 15 pages (dont l'inscription des agents, l'espace administrateur et la gestion des fiches), navigation par rôle, états vides, squelettes de chargement, messages d'erreur, session expirée, affichage smartphone.
- 117 tests automatisés côté serveur.

### Incomplet ou volontairement absent
- **Aucun modèle n'est livré avec ce dépôt.** Les scripts de `ml/` permettent d'en entraîner un et de mesurer sa performance sur un jeu public ; cette performance ne vaut pas pour le terrain.
- Aucune fiche de recommandation réelle (à rédiger à partir de sources fiables et à faire valider) : seules des fiches de démonstration sont fournies.
- L'administrateur gère les comptes des agents et les fiches ; il n'a pas d'écran de gestion des producteurs, et aucune notification n'est envoyée par SMS ou e-mail. Les alertes affichées sont celles du tableau de bord.
- Pas de changement de mot de passe ni de récupération de mot de passe.
- Les images vivent dans un dossier du serveur ; pas de stockage objet (cloud).
- Le limiteur de tentatives est en mémoire : il est remis à zéro au redémarrage et ne se partage pas entre plusieurs instances du serveur.
- Pas d'analyse en file d'attente dédiée : elle s'exécute dans le processus de l'API (suffisant pour une démonstration, pas pour une forte charge).

### Non vérifié
- Test avec un véritable service d'IA et de vraies photographies de cacaoyers (les vérifications ont utilisé le mode démonstration ou un faux fournisseur de test).
- Navigateurs autres que Chrome/Chromium ; vrais smartphones (seule une fenêtre de 390 px de large a été simulée).
- Interface : aucun test automatisé ; les écrans ont été inspectés à la main, pas tous les états d'erreur.
- Déploiement HTTPS réel.
- Accessibilité complète (lecteurs d'écran, contrastes mesurés).

## 13. Structure du dépôt

```
coopagri-aza/
├─ frontend/        React + Vite (pages, composants, services d'appel à l'API)
├─ backend/         API Express (routes, contrôleurs, services, validation, tests)
│  └─ uploads/      images privées (non versionnées)
├─ database/        schema.sql, seed.sql
├─ docs/            ARCHITECTURE.md, API.md, DOSSIER_POUR_REDACTION_RAPPORT.md, captures/
└─ .gitignore
```
