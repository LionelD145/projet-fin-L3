-- =====================================================================
-- COOPAGRI-AZA : migration v2
-- Ajoute la qualification de la demande au diagnostic :
--   organe      : partie de la plante photographiée
--   symptomes   : indicateurs cochés par le producteur (codes séparés par des virgules)
--   localite    : village ou campement déclaré
--   latitude, longitude : position approximative du signalement
--
-- À exécuter UNE SEULE FOIS sur une base existante (MySQL 8.x / MariaDB 10.x).
-- Les cinq colonnes sont NULL : les diagnostics déjà enregistrés restent valides.
-- =====================================================================

USE coopagri_aza;

ALTER TABLE diagnostic
  ADD COLUMN organe ENUM('FEUILLE_JEUNE', 'FEUILLE_AGEE', 'RAMEAU', 'CABOSSE', 'ARBRE') NULL AFTER chemin_image,
  ADD COLUMN symptomes VARCHAR(200) NULL AFTER organe,
  ADD COLUMN localite VARCHAR(80) NULL AFTER symptomes,
  ADD COLUMN latitude DECIMAL(9,5) NULL AFTER localite,
  ADD COLUMN longitude DECIMAL(9,5) NULL AFTER latitude;

-- Index pour la carte des foyers (regroupement par localité puis par date).
ALTER TABLE diagnostic
  ADD INDEX idx_diagnostic_localite (localite, date_heure);
