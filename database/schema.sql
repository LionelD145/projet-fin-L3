-- =====================================================================
-- COOPAGRI-AZA : schéma de la base de données (cinq tables du mémoire)
-- Compatible MySQL 8.x (testé sur MariaDB 10.11, voir README).
--
-- Règles de suppression et de mise à jour (résumé) :
--   utilisateur  -> utilisateur     : SET NULL (decide_par : l'administrateur qui a validé ou refusé un agent).
--   utilisateur  -> diagnostic      : RESTRICT. Un utilisateur ayant des diagnostics n'est
--                                      jamais supprimé ; on le désactive (actif = 0).
--   maladie      -> diagnostic      : SET NULL. Retirer une maladie du référentiel ne détruit
--                                      pas l'historique des diagnostics.
--   maladie      -> traitement      : SET NULL. Une fiche rattachée à une maladie retirée du
--                                      référentiel devient un conseil général.
--   diagnostic   -> recommandation  : CASCADE. Supprimer un diagnostic supprime ses recommandations.
--   traitement   -> recommandation  : RESTRICT. Une fiche déjà affichée ne peut pas être supprimée ;
--                                      on la retire en passant son statut à 'retiree'.
--   Mises à jour des clés : CASCADE partout (les clés sont auto-incrémentées, donc stables).
-- =====================================================================

CREATE DATABASE IF NOT EXISTS coopagri_aza
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE coopagri_aza;

-- ---------------------------------------------------------------------
-- 1. UTILISATEUR
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS utilisateur (
  id_utilisateur    INT UNSIGNED NOT NULL AUTO_INCREMENT,
  nom               VARCHAR(120) NOT NULL,
  telephone         VARCHAR(20)  NOT NULL,
  email             VARCHAR(255) NULL,
  mot_de_passe_hash VARCHAR(255) NOT NULL,
  role              ENUM('PRODUCTEUR', 'AGENT', 'ADMIN') NOT NULL DEFAULT 'PRODUCTEUR',
  date_creation     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  actif             TINYINT(1) NOT NULL DEFAULT 1,
  -- Validation des comptes AGENT par un administrateur :
  --   'en_attente' : l'agent s'est inscrit, il ne peut pas encore se connecter ;
  --   'validee'    : compte utilisable (valeur par défaut : producteurs, administrateurs, agents validés) ;
  --   'refusee'    : demande refusée par un administrateur.
  -- 'actif' reste le moyen de suspendre ensuite un compte déjà validé.
  statut_validation ENUM('validee', 'en_attente', 'refusee') NOT NULL DEFAULT 'validee',
  date_decision     DATETIME NULL,          -- date de la dernière décision d'un administrateur
  decide_par        INT UNSIGNED NULL,      -- l'administrateur qui l'a prise (NULL s'il est supprimé)
  PRIMARY KEY (id_utilisateur),
  UNIQUE KEY uq_utilisateur_telephone (telephone),
  UNIQUE KEY uq_utilisateur_email (email),   -- plusieurs NULL autorisés
  KEY idx_utilisateur_role (role),
  KEY idx_utilisateur_validation (role, statut_validation),
  CONSTRAINT ck_utilisateur_actif CHECK (actif IN (0, 1)),
  -- Seuls les comptes AGENT passent par une validation : un producteur ou un administrateur est toujours « validee ».
  CONSTRAINT ck_utilisateur_validation CHECK (role = 'AGENT' OR statut_validation = 'validee'),
  CONSTRAINT fk_utilisateur_decide_par FOREIGN KEY (decide_par)
    REFERENCES utilisateur (id_utilisateur) ON DELETE SET NULL ON UPDATE CASCADE
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 2. MALADIE
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS maladie (
  id_maladie  INT UNSIGNED NOT NULL AUTO_INCREMENT,
  nom         VARCHAR(150) NOT NULL,
  description TEXT NULL,
  statut      ENUM('active', 'inactive') NOT NULL DEFAULT 'active',
  PRIMARY KEY (id_maladie),
  UNIQUE KEY uq_maladie_nom (nom)
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 3. TRAITEMENT (fiche de recommandation agronomique)
-- Une fiche n'est « validee » que si une source ET une date de validation existent.
--
-- Rattachement d'une fiche à un diagnostic (table 5) : une fiche peut viser
--   • une maladie précise (id_maladie renseigné) : elle n'est proposée qu'aux diagnostics
--     portant sur cette maladie ;
--   • toutes les maladies (id_maladie NULL) : conseil général de prévention/surveillance.
-- categorie et priorite servent au classement des conseils présentés au producteur.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS traitement (
  id_traitement     INT UNSIGNED NOT NULL AUTO_INCREMENT,
  id_maladie        INT UNSIGNED NULL,
  titre             VARCHAR(200) NOT NULL,
  description       TEXT NOT NULL,
  precautions       TEXT NULL,
  categorie         ENUM('prevention', 'surveillance', 'action', 'information') NOT NULL DEFAULT 'information',
  priorite          TINYINT UNSIGNED NOT NULL DEFAULT 1,
  source_reference  VARCHAR(500) NULL,
  date_validation   DATE NULL,
  statut_validation ENUM('brouillon', 'validee', 'retiree') NOT NULL DEFAULT 'brouillon',
  date_creation     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  date_modification DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id_traitement),
  KEY idx_traitement_statut (statut_validation),
  KEY idx_traitement_maladie (id_maladie, statut_validation),
  CONSTRAINT fk_traitement_maladie FOREIGN KEY (id_maladie)
    REFERENCES maladie (id_maladie) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT ck_traitement_priorite CHECK (priorite BETWEEN 1 AND 3),
  CONSTRAINT ck_traitement_validee CHECK (
    statut_validation <> 'validee'
    OR (source_reference IS NOT NULL AND date_validation IS NOT NULL)
  )
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 4. DIAGNOSTIC
-- etat_traitement = état TECHNIQUE du traitement de l'image.
-- resultat        = résultat MÉTIER de l'analyse (NULL tant qu'aucun résultat n'existe).
-- Les deux colonnes sont volontairement séparées.
-- Pour un résultat issu du mode démonstration, version_modele vaut 'demo-simulation'.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS diagnostic (
  id_diagnostic    INT UNSIGNED NOT NULL AUTO_INCREMENT,
  id_utilisateur   INT UNSIGNED NOT NULL,
  id_maladie       INT UNSIGNED NULL,
  date_heure       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  chemin_image     VARCHAR(255) NOT NULL,
  -- Qualification de la demande (ajoutée pour le repérage géolocalisé) :
  organe           ENUM('FEUILLE_JEUNE', 'FEUILLE_AGEE', 'RAMEAU', 'CABOSSE', 'ARBRE') NULL,
  symptomes        VARCHAR(200) NULL,   -- codes d'indicateurs séparés par des virgules
  localite         VARCHAR(80)  NULL,   -- village ou campement déclaré
  latitude         DECIMAL(9,5) NULL,
  longitude        DECIMAL(9,5) NULL,
  etat_traitement  ENUM('pending', 'processing', 'completed', 'error') NOT NULL DEFAULT 'pending',
  resultat         ENUM('sain_selon_modele', 'suspicion_swollen_shoot', 'indetermine') NULL,
  score_confiance  DECIMAL(5,4) NULL,
  version_modele   VARCHAR(100) NULL,
  PRIMARY KEY (id_diagnostic),
  KEY idx_diagnostic_utilisateur_date (id_utilisateur, date_heure),
  KEY idx_diagnostic_resultat_etat (resultat, etat_traitement),
  KEY idx_diagnostic_maladie (id_maladie),
  CONSTRAINT fk_diagnostic_utilisateur FOREIGN KEY (id_utilisateur)
    REFERENCES utilisateur (id_utilisateur) ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT fk_diagnostic_maladie FOREIGN KEY (id_maladie)
    REFERENCES maladie (id_maladie) ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT ck_diagnostic_score CHECK (score_confiance IS NULL OR (score_confiance >= 0 AND score_confiance <= 1))
) ENGINE=InnoDB;

-- ---------------------------------------------------------------------
-- 5. RECOMMANDATION
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS recommandation (
  id_recommandation INT UNSIGNED NOT NULL AUTO_INCREMENT,
  id_diagnostic     INT UNSIGNED NOT NULL,
  id_traitement     INT UNSIGNED NOT NULL,
  date_affichage    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ordre_affichage   SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  commentaire       TEXT NULL,
  PRIMARY KEY (id_recommandation),
  UNIQUE KEY uq_recommandation_diag_trait (id_diagnostic, id_traitement),
  KEY idx_recommandation_traitement (id_traitement),
  CONSTRAINT fk_recommandation_diagnostic FOREIGN KEY (id_diagnostic)
    REFERENCES diagnostic (id_diagnostic) ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT fk_recommandation_traitement FOREIGN KEY (id_traitement)
    REFERENCES traitement (id_traitement) ON DELETE RESTRICT ON UPDATE CASCADE
) ENGINE=InnoDB;
