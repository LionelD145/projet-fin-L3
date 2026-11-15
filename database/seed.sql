-- =====================================================================
-- COOPAGRI-AZA : DONNÉES DE DÉMONSTRATION
-- ATTENTION : ces données sont FICTIVES. Elles ne proviennent d'aucune
-- véritable coopérative et ne doivent jamais servir de conseil agronomique.
-- À ne pas charger en production.
--
-- Comptes de démonstration (mot de passe commun : Demo#2026)
--   Producteur 1 : 0100000001
--   Producteur 2 : 0100000003   (sert à vérifier l'isolation entre producteurs)
--   Agent        : 0100000002
-- =====================================================================

USE coopagri_aza;

INSERT INTO utilisateur (nom, telephone, email, mot_de_passe_hash, role) VALUES
  ('[DEMO] Producteur Un',   '0100000001', NULL, '$2a$10$cIeXPCvr81rkLpbEeSNyj.dDuAICd19y4aR5l9qkqZP1SCV0i.Xpy', 'PRODUCTEUR'),
  ('[DEMO] Agent Un',        '0100000002', NULL, '$2a$10$cIeXPCvr81rkLpbEeSNyj.dDuAICd19y4aR5l9qkqZP1SCV0i.Xpy', 'AGENT'),
  ('[DEMO] Producteur Deux', '0100000003', NULL, '$2a$10$cIeXPCvr81rkLpbEeSNyj.dDuAICd19y4aR5l9qkqZP1SCV0i.Xpy', 'PRODUCTEUR'),
  ('[DEMO] Administrateur',  '0100000009', NULL, '$2a$10$cIeXPCvr81rkLpbEeSNyj.dDuAICd19y4aR5l9qkqZP1SCV0i.Xpy', 'ADMIN')
ON DUPLICATE KEY UPDATE nom = VALUES(nom);

-- Un agent qui vient de s'inscrire et attend la validation d'un administrateur (pour essayer l'écran de validation).
INSERT INTO utilisateur (nom, telephone, email, mot_de_passe_hash, role, statut_validation) VALUES
  ('[DEMO] Agent en attente', '0100000004', NULL, '$2a$10$cIeXPCvr81rkLpbEeSNyj.dDuAICd19y4aR5l9qkqZP1SCV0i.Xpy', 'AGENT', 'en_attente')
ON DUPLICATE KEY UPDATE nom = VALUES(nom);

-- Référentiel : la première version est centrée sur le swollen shoot.
-- (Ce n'est pas une donnée de démonstration : c'est la maladie ciblée par le mémoire.
--  La description est volontairement minimale et reste à compléter à partir d'une source agronomique.)
INSERT INTO maladie (nom, description, statut) VALUES
  ('Swollen shoot du cacaoyer',
   'Maladie virale du cacaoyer (Cacao swollen shoot virus). Description détaillée à compléter et à valider à partir d''une source agronomique fiable.',
   'active')
ON DUPLICATE KEY UPDATE nom = VALUES(nom);

-- Fiche de démonstration : statut « brouillon », donc JAMAIS affichée aux producteurs.
-- Elle sert uniquement à vérifier qu'une fiche non validée reste invisible.
INSERT INTO traitement (titre, description, precautions, source_reference, date_validation, statut_validation) VALUES
  ('[DÉMONSTRATION] Fiche d''exemple non validée',
   'Texte fictif servant uniquement à tester l''interface. Ne constitue pas un conseil agronomique.',
   'Aucune. Fiche fictive.',
   NULL,
   NULL,
   'brouillon');

-- ---------------------------------------------------------------------
-- Fiches de recommandation de DÉMONSTRATION, validées.
-- Elles ne contiennent volontairement AUCUN conseil de traitement, de produit ni de dose :
-- uniquement des consignes de suivi et de recours à un professionnel. Elles servent à montrer
-- le fonctionnement du système de recommandation (classement par priorité, fiches propres à une
-- maladie / fiches générales). À remplacer par de vraies fiches relues par un agronome.
-- ---------------------------------------------------------------------
INSERT INTO traitement
  (id_maladie, titre, description, precautions, categorie, priorite, source_reference, date_validation, statut_validation)
VALUES
  ((SELECT id_maladie FROM maladie WHERE nom = 'Swollen shoot du cacaoyer' LIMIT 1),
   '[DÉMONSTRATION] Faire examiner le plant par un professionnel',
   'Contenu fictif de démonstration, sans valeur agronomique. Ce diagnostic automatique n''est pas une confirmation : faites examiner le plant par un agent de la coopérative ou un technicien agricole avant toute décision.',
   'Ne traitez pas le plant sur la seule base de cette indication automatique.',
   'action', 3,
   'Fiche de démonstration (contenu fictif, aucune valeur agronomique)',
   '2026-01-15', 'validee'),

  ((SELECT id_maladie FROM maladie WHERE nom = 'Swollen shoot du cacaoyer' LIMIT 1),
   '[DÉMONSTRATION] Refaire une photo du même plant dans quelques jours',
   'Contenu fictif de démonstration, sans valeur agronomique. Photographiez à nouveau le même plant quelques jours plus tard, en plein jour, pour conserver une trace de son évolution et la montrer à un professionnel.',
   NULL,
   'surveillance', 2,
   'Fiche de démonstration (contenu fictif, aucune valeur agronomique)',
   '2026-01-16', 'validee'),

  (NULL,
   '[DÉMONSTRATION] Une seule photo ne suffit pas',
   'Contenu fictif de démonstration, sans valeur agronomique. L''indication donnée par l''application reste à confirmer : plusieurs photos et l''avis d''une personne compétente sont préférables.',
   NULL,
   'information', 1,
   'Fiche de démonstration (contenu fictif, aucune valeur agronomique)',
   '2026-01-17', 'validee'),

  (NULL,
   '[DÉMONSTRATION] Photographier régulièrement ses plants',
   'Contenu fictif de démonstration, sans valeur agronomique. Prendre des photos à intervalles réguliers permet de garder un suivi de ses plants et de repérer plus tôt un changement.',
   NULL,
   'prevention', 1,
   'Fiche de démonstration (contenu fictif, aucune valeur agronomique)',
   '2026-01-18', 'validee');
