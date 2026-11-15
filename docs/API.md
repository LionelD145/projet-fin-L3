# Référence de l'API REST — COOPAGRI-AZA

Toutes les routes commencent par `/api`. Les réponses sont en JSON.

- Succès : `{ "data": ... }` (et `"pagination"` pour les listes).
- Erreur : `{ "error": { "code": "CODE_STABLE", "message": "Message lisible", "details": { champ: message } } }`.
- Authentification : cookie `coopagri_token` (httpOnly), posé par `login` ou `register`.
- Toute requête qui **modifie** des données (`POST`, `PATCH`) doit porter l'en-tête `X-Requested-With: COOPAGRI` (défense CSRF complémentaire). Sans lui : `403 EN_TETE_REQUIS`.

## Authentification

| Méthode et route | Rôle | Corps / paramètres | Réponses |
|---|---|---|---|
| `POST /auth/register` | public | `nom`, `telephone`, `email` (facultatif), `mot_de_passe`. Tout autre champ (ex. `role`) est refusé. | `201` utilisateur (toujours `PRODUCTEUR`) · `400 DONNEES_INVALIDES` · `409 TELEPHONE_DEJA_UTILISE` / `EMAIL_DEJA_UTILISE` |
| `POST /auth/register-agent` | public | `nom`, `telephone`, `email` (facultatif), `mot_de_passe`. Tout autre champ (`role`, `statut_validation`…) est refusé. | `201` `{ statut_validation: "en_attente", message }` — **aucune session ouverte** · `400 DONNEES_INVALIDES` · `409 TELEPHONE_DEJA_UTILISE` / `EMAIL_DEJA_UTILISE` |
| `POST /auth/login` | public | `telephone`, `mot_de_passe` | `200` utilisateur · `401 IDENTIFIANTS_INCORRECTS` (même message pour numéro inconnu, mauvais mot de passe, compte désactivé) · `403 COMPTE_EN_ATTENTE` / `COMPTE_REFUSE` (agent non validé ; renvoyé **seulement si le mot de passe est correct**) · `429 TROP_DE_TENTATIVES` (5 échecs / 15 min par numéro) |
| `POST /auth/logout` | public | — | `200` (efface le cookie) |
| `GET /auth/me` | connecté | — | `200` utilisateur · `401 NON_AUTHENTIFIE` / `SESSION_EXPIREE` |
| `PATCH /auth/me` | connecté | `nom`, `email` uniquement | `200` · `400` si un autre champ est envoyé · `409 EMAIL_DEJA_UTILISE` |
| `GET /ai/status` | connecté | — | `200` `{ mode, configured, message, max_upload_mb }` |

## Diagnostics (PRODUCTEUR, uniquement les siens)

Un diagnostic qui n'appartient pas à l'utilisateur connecté répond `404 DIAGNOSTIC_INTROUVABLE` (même réponse qu'un identifiant inexistant).

| Méthode et route | Paramètres | Réponses |
|---|---|---|
| `POST /diagnostics` | `multipart/form-data`, champ fichier `image` (JPEG, PNG ou WebP) | `202` diagnostic à l'état `pending` (l'analyse se poursuit en arrière-plan) · `400 IMAGE_MANQUANTE` · `413 IMAGE_TROP_VOLUMINEUSE` · `415 TYPE_FICHIER_REFUSE` · `422 IMAGE_ILLISIBLE` · `429 TROP_D_ENVOIS` · `503 IA_NON_CONFIGUREE` |
| `GET /diagnostics` | `page`, `limit` (≤ 50), `resultat`, `etat` | `200` liste paginée, du plus récent au plus ancien |
| `GET /diagnostics/:id` | — | `200` diagnostic + `recommandations` · `404` |
| `GET /diagnostics/:id/image` | — | image (non publique, `Cache-Control: private, no-store`) · `404` |
| `GET /diagnostics/:id/recommendations` | — | `200` liste des fiches **validées** rattachées |

Objet diagnostic : `id`, `date_heure`, `etat_traitement` (`pending` · `processing` · `completed` · `error`), `resultat` (`sain_selon_modele` · `suspicion_swollen_shoot` · `indetermine` · `null`), `score_confiance`, `version_modele`, `est_simulation`, `maladie`, `image_url`.

L'état technique et le résultat métier sont deux champs distincts : un diagnostic `error` n'a pas de résultat.
`score_confiance` est un indice brut du modèle, **non calibré** : ce n'est pas une probabilité de maladie.

## Espace agent (AGENT, lecture seule)

| Méthode et route | Paramètres | Réponses |
|---|---|---|
| `GET /agent/diagnostics` | `page`, `limit`, `type` = `suspicion` · `indetermine` · `erreur` | `200` diagnostics « à suivre » avec nom et téléphone du producteur |
| `GET /agent/diagnostics/:id` | — | `200` détail + fiches affichées · `404` si le diagnostic n'est pas « à suivre » |
| `GET /agent/diagnostics/:id/image` | — | image |

Les diagnostics « sains selon le modèle » ne sont pas exposés à l'agent.

## Recommandations

| Méthode et route | Rôle | Réponses |
|---|---|---|
| `GET /recommendations` | PRODUCTEUR : fiches `validee` uniquement (le filtre `?statut` est ignoré). AGENT : toutes les fiches | `200` liste triée par priorité décroissante |

Paramètres facultatifs (agent ; producteur limité aux fiches validées) : `statut` = `brouillon` · `validee` · `retiree`, `categorie` = `prevention` · `surveillance` · `action` · `information`, `maladie` (identifiant), `q` (recherche dans le titre, le contenu et la source). Toute valeur invalide répond `400 DONNEES_INVALIDES`.

Objet fiche : `id`, `titre`, `description`, `precautions`, `categorie`, `priorite` (1 à 3), `maladie_id`, `maladie` (nom, `null` pour un conseil général), `source_reference`, `date_validation`, `statut_validation`, `date_creation`, `date_modification`.

Règle d'affichage d'une recommandation pour un diagnostic : fiche `validee` **et** diagnostic `completed` **et** résultat `suspicion_swollen_shoot`, **et** fiche applicable (maladie du diagnostic, ou conseil général). Le classement est : spécificité (fiche de la maladie) puis priorité décroissante puis ancienneté ; au plus 6 conseils par diagnostic. Le filtre et l'ordre sont recalculés à chaque lecture : une fiche retirée disparaît immédiatement, une fiche validée après coup apparaît.

Chaque recommandation renvoyée dans un diagnostic porte en plus `ordre`, `date_affichage`, `commentaire` et `motif` (phrase expliquant pourquoi la fiche est proposée : maladie concernée ou conseil général).

## Tableaux de bord

| Route | Rôle | Contenu |
|---|---|---|
| `GET /dashboard/producer` | PRODUCTEUR | total, en cours, erreurs, répartition par résultat, 5 diagnostics récents, dernier résultat, nombre de fiches validées, `conseils` |
| `GET /dashboard/agent` | AGENT | totaux à suivre, totaux sur 7 jours, alertes calculées, 10 derniers diagnostics à suivre |

`conseils` : `{ motif: "suspicion" | "prevention" | null, diagnostic_id, fiches: [...] }`. Il provient du dernier diagnostic terminé avec suspicion s'il en existe un (fiches rattachées classées), sinon de conseils généraux de prévention (`id_maladie` nul, catégorie `prevention`).

Tous les chiffres sont calculés à partir de la base ; aucune statistique n'est inventée.

## Autres

| Route | Réponse |
|---|---|
| `GET /health` | `200 { status: "ok", database: "ok" }` ou `503 BASE_INDISPONIBLE` |

## Codes d'erreur transversaux

`401 NON_AUTHENTIFIE`, `401 SESSION_EXPIREE`, `403 ACCES_REFUSE` (mauvais rôle), `403 EN_TETE_REQUIS`, `404 ROUTE_INTROUVABLE`, `429 TROP_DE_REQUETES`, `500 ERREUR_SERVEUR` (sans détail technique ; le détail va dans le journal).

## Administration des agents (ADMIN uniquement)

Les routes `/admin/*` répondent `401` sans session et `403 ACCES_REFUSE` à tout autre rôle. L'administrateur n'a **aucun** accès aux diagnostics ni aux images des producteurs : il gère les comptes des agents et le contenu du référentiel de recommandations. Pour les agents, il ne peut agir que sur des comptes de rôle `AGENT` (un identifiant de producteur ou d'administrateur répond `404 AGENT_INTROUVABLE`).

| Méthode et route | Paramètres | Réponses |
|---|---|---|
| `GET /admin/summary` | — | `200` `{ agents_en_attente, agents_actifs, agents_desactives, agents_refuses, producteurs }` |
| `GET /admin/agents` | `page`, `limit` (≤ 50), `statut` : `en_attente`, `actif`, `desactive` ou `refusee` | `200` liste paginée (demandes en attente d'abord) ; chaque agent : `id`, `nom`, `telephone`, `email`, `etat`, `date_creation`, `date_decision`, `decide_par` · `400` si `statut` inconnu |
| `PATCH /admin/agents/:id` | `{ "action": "valider" \| "refuser" \| "desactiver" \| "reactiver" }` — aucun autre champ (`400`) | `200` `{ agent }` · `404 AGENT_INTROUVABLE` · `409 ACTION_IMPOSSIBLE` si l'état actuel ne le permet pas |

Transitions autorisées : `valider` depuis en attente ou refusé ; `refuser` depuis en attente ; `desactiver` depuis actif ; `reactiver` depuis désactivé. Chaque décision est enregistrée (administrateur, date). Un compte désactivé ou dont la validation est retirée perd son accès **immédiatement**, même avec une session ouverte.

## Administration des fiches de recommandation (ADMIN uniquement)

| Méthode et route | Paramètres | Réponses |
|---|---|---|
| `GET /admin/fiches/summary` | — | `200` `{ fiches_validees, fiches_brouillon, fiches_retirees, fiches_generales }` |
| `GET /admin/fiches` | `page`, `limit` (≤ 50), `statut`, `categorie`, `maladie`, `q` | `200` liste paginée (brouillons d'abord, puis priorité) + `pagination` |
| `POST /admin/fiches` | `titre` (4 à 200), `description` (10 à 5000), `categorie`, `priorite` (1 à 3), `id_maladie` (nullable), `precautions`, `source_reference`, `date_validation` (`AAAA-MM-JJ`), `statut_validation` : `brouillon` (défaut) ou `validee` | `201 { fiche }` · `400 DONNEES_INVALIDES` / `FICHE_INCOMPLETE` / `MALADIE_INTROUVABLE` |
| `GET /admin/fiches/:id` | — | `200 { fiche }` · `404 FICHE_INTROUVABLE` |
| `PATCH /admin/fiches/:id` | Champs de contenu uniquement (pas `statut_validation`) | `200 { fiche }` · `400` si un champ est inconnu ou si une fiche déjà validée deviendrait incomplète |
| `POST /admin/fiches/:id/decision` | `{ "action": "valider" \| "retirer" \| "brouillon" }` | `200 { fiche }` · `400 FICHE_INCOMPLETE` (source ou date manquante) · `404` · `409 ACTION_IMPOSSIBLE` |
| `GET /admin/maladies` | — | `200` liste des maladies actives `{ id, nom, description }` |

Transitions : `valider` depuis brouillon ou retirée (exige une source **et** une date de validation) ; `retirer` depuis validée ; `brouillon` depuis validée ou retirée. Chaque transition est un `UPDATE` conditionnel unique : deux administrateurs simultanés ne produisent pas d'état incohérent. Une fiche validée avec une source et une date est immédiatement proposée aux diagnostics concernés lors de leur prochaine consultation ; une fiche retirée disparaît immédiatement.
