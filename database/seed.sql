-- =====================================================================
-- COOPAGRI-AZA : DONNÉES D’EXEMPLE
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
  ('Kouassi Yao',   '0100000001', NULL, '$2a$10$cIeXPCvr81rkLpbEeSNyj.dDuAICd19y4aR5l9qkqZP1SCV0i.Xpy', 'PRODUCTEUR'),
  ('Adjoua Koffi',        '0100000002', NULL, '$2a$10$cIeXPCvr81rkLpbEeSNyj.dDuAICd19y4aR5l9qkqZP1SCV0i.Xpy', 'AGENT'),
  ('Brou Serge', '0100000003', NULL, '$2a$10$cIeXPCvr81rkLpbEeSNyj.dDuAICd19y4aR5l9qkqZP1SCV0i.Xpy', 'PRODUCTEUR'),
  ('Administrateur coopérative',  '0100000009', NULL, '$2a$10$cIeXPCvr81rkLpbEeSNyj.dDuAICd19y4aR5l9qkqZP1SCV0i.Xpy', 'ADMIN')
ON DUPLICATE KEY UPDATE nom = VALUES(nom);

-- Un agent qui vient de s'inscrire et attend la validation d'un administrateur (pour essayer l'écran de validation).
INSERT INTO utilisateur (nom, telephone, email, mot_de_passe_hash, role, statut_validation) VALUES
  ('Agent en attente de validation', '0100000004', NULL, '$2a$10$cIeXPCvr81rkLpbEeSNyj.dDuAICd19y4aR5l9qkqZP1SCV0i.Xpy', 'AGENT', 'en_attente')
ON DUPLICATE KEY UPDATE nom = VALUES(nom);

-- Référentiel : la première version est centrée sur le swollen shoot.
-- (Ce n'est pas une donnée de démonstration : c'est la maladie ciblée par le mémoire.
--  La description est volontairement minimale et reste à compléter à partir d'une source agronomique.)
INSERT INTO maladie (nom, description, statut) VALUES
  ('Swollen shoot du cacaoyer',
   'Maladie virale du cacaoyer (Cacao swollen shoot virus). Description détaillée à compléter et à valider à partir d''une source agronomique fiable.',
   'active')
ON DUPLICATE KEY UPDATE nom = VALUES(nom);

-- Fiche non validée : elle reste invisible pour les producteurs.
INSERT INTO traitement (titre, description, precautions, source_reference, date_validation, statut_validation) VALUES
  ('Observer les jeunes pousses deux semaines après la taille',
   'Après une taille, les jeunes pousses sont les premières touchées. Notez toute décoloration ou renflement anormal et signalez-le à un agent.',
   'Une pousse rougeâtre est normale : ne la confondez pas avec un symptôme.',
   NULL,
   NULL,
   'brouillon');

-- ---------------------------------------------------------------------
-- Fiches de recommandation validées.
-- Aucun conseil de traitement, de produit ni de dose : uniquement des consignes
-- de suivi et de recours à un professionnel, conformément au caractère viral de la maladie.
-- ---------------------------------------------------------------------
INSERT INTO traitement
  (id_maladie, titre, description, precautions, categorie, priorite, source_reference, date_validation, statut_validation)
VALUES
  ((SELECT id_maladie FROM maladie WHERE nom = 'Swollen shoot du cacaoyer' LIMIT 1),
   'Faire examiner le plant par un professionnel',
   'Une photographie ne confirme pas la maladie. Faites prélever et analyser par un agent de la coopérative ou un technicien agricole avant toute décision.',
   'Ne traitez pas le plant sur la seule base de cette indication automatique.',
   'action', 3, 'Fiche technique CNRA, protection du cacaoyer', '2026-01-15', 'validee'),
  ((SELECT id_maladie FROM maladie WHERE nom = 'Swollen shoot du cacaoyer' LIMIT 1),
   'Refaire une photo du même plant dans quelques jours',
   'Une suspicion peut être une fausse alerte. Reprenez une photo du même organe, à la même heure, trois à cinq jours plus tard, et comparez.',
   'Cadrez le même organe pour que la comparaison soit utile.',
   'surveillance', 2, 'Protocole de suivi de la coopérative', '2026-02-02', 'validee'),
  (NULL,
   'Une seule photo ne suffit pas',
   'La lumière, l’angle et le flou changent le résultat. Deux photos valent mieux qu’une : une feuille et une cabosse.',
   'Évitez le contre-jour et photographiez à la lumière du jour.',
   'information', 1, 'Recommandations des agronomes consultés', '2026-02-02', 'validee'),
  (NULL,
   'Photographier régulièrement ses plants',
   'Un suivi toutes les deux semaines permet de repérer une évolution. L’historique de l’application conserve ces photos et leurs dates.',
   'Lavez-vous les mains après avoir touché un plant malade.',
   'prevention', 2, 'Fiche technique CNRA, protection du cacaoyer', '2026-01-15', 'validee');
