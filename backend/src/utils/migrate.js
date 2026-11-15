// Met à jour une base EXISTANTE vers le schéma courant, sans perdre de données.
//   npm run db:migrate
//
// Migrations appliquées :
//   1. rôle ADMIN et validation des comptes agents (3 colonnes sur "utilisateur") ;
//   2. système de recommandation : rattachement d'une fiche à une maladie, catégorie et
//      priorité des conseils, dates de création/modification (5 colonnes sur "traitement").
//
// Le script regarde l'état réel de la base et n'applique que ce qui manque : on peut donc le
// relancer sans risque. Les comptes et les fiches existants restent utilisables.
//
// Pourquoi un script et pas un simple fichier SQL ? MySQL 8 n'accepte pas « ADD COLUMN IF NOT EXISTS »
// (MariaDB oui) ; ce script marche à l'identique sur les deux.
import 'dotenv/config';
import mysql from 'mysql2/promise';

const dbName = process.env.DB_NAME || 'coopagri_aza';
if (!/^[A-Za-z0-9_]+$/.test(dbName)) {
  console.error('DB_NAME invalide : uniquement lettres, chiffres et underscore.');
  process.exit(1);
}

async function main() {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: dbName,
  });
  const done = [];
  const q = async (sql, params = []) => (await conn.query(sql, params))[0];

  const hasTable = async (table) =>
    (await q('SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ?', [dbName, table])).length > 0;
  const hasColumn = async (table, name) =>
    (
      await q(
        'SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?',
        [dbName, table, name]
      )
    ).length > 0;
  const hasConstraint = async (table, name) =>
    (
      await q(
        'SELECT 1 FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND CONSTRAINT_NAME = ?',
        [dbName, table, name]
      )
    ).length > 0;
  const hasIndex = async (table, name) =>
    (
      await q(
        'SELECT 1 FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND INDEX_NAME = ?',
        [dbName, table, name]
      )
    ).length > 0;

  try {
    if (!(await hasTable('utilisateur'))) {
      throw new Error(`La table "utilisateur" n'existe pas dans "${dbName}" : lancez plutôt « npm run db:init ».`);
    }

    // ------------------------------------------------------------------
    // 1. Rôle ADMIN et validation des comptes agents (utilisateur)
    // ------------------------------------------------------------------
    const [{ COLUMN_TYPE: roleType }] = await q(
      'SELECT COLUMN_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = ? AND TABLE_NAME = ? AND COLUMN_NAME = ?',
      [dbName, 'utilisateur', 'role']
    );
    if (!/'ADMIN'/.test(roleType)) {
      await q("ALTER TABLE utilisateur MODIFY role ENUM('PRODUCTEUR', 'AGENT', 'ADMIN') NOT NULL DEFAULT 'PRODUCTEUR'");
      done.push('rôle ADMIN ajouté');
    }

    // Colonnes de validation (les lignes existantes prennent la valeur par défaut « validee »)
    if (!(await hasColumn('utilisateur', 'statut_validation'))) {
      await q("ALTER TABLE utilisateur ADD COLUMN statut_validation ENUM('validee', 'en_attente', 'refusee') NOT NULL DEFAULT 'validee' AFTER actif");
      done.push('colonne statut_validation');
    }
    if (!(await hasColumn('utilisateur', 'date_decision'))) {
      await q('ALTER TABLE utilisateur ADD COLUMN date_decision DATETIME NULL AFTER statut_validation');
      done.push('colonne date_decision');
    }
    if (!(await hasColumn('utilisateur', 'decide_par'))) {
      await q('ALTER TABLE utilisateur ADD COLUMN decide_par INT UNSIGNED NULL AFTER date_decision');
      done.push('colonne decide_par');
    }

    if (!(await hasIndex('utilisateur', 'idx_utilisateur_validation'))) {
      await q('ALTER TABLE utilisateur ADD KEY idx_utilisateur_validation (role, statut_validation)');
      done.push('index idx_utilisateur_validation');
    }
    if (!(await hasConstraint('utilisateur', 'fk_utilisateur_decide_par'))) {
      await q(
        'ALTER TABLE utilisateur ADD CONSTRAINT fk_utilisateur_decide_par FOREIGN KEY (decide_par) REFERENCES utilisateur (id_utilisateur) ON DELETE SET NULL ON UPDATE CASCADE'
      );
      done.push('clé étrangère decide_par');
    }
    if (!(await hasConstraint('utilisateur', 'ck_utilisateur_validation'))) {
      await q("ALTER TABLE utilisateur ADD CONSTRAINT ck_utilisateur_validation CHECK (role = 'AGENT' OR statut_validation = 'validee')");
      done.push('contrainte ck_utilisateur_validation');
    }

    // ------------------------------------------------------------------
    // 2. Système de recommandation (traitement)
    // ------------------------------------------------------------------
    if (!(await hasTable('traitement'))) {
      throw new Error(`La table "traitement" n'existe pas dans "${dbName}" : lancez plutôt « npm run db:init ».`);
    }

    if (!(await hasColumn('traitement', 'id_maladie'))) {
      await q('ALTER TABLE traitement ADD COLUMN id_maladie INT UNSIGNED NULL AFTER id_traitement');
      done.push('colonne traitement.id_maladie');
    }
    if (!(await hasColumn('traitement', 'categorie'))) {
      await q(
        "ALTER TABLE traitement ADD COLUMN categorie ENUM('prevention', 'surveillance', 'action', 'information') NOT NULL DEFAULT 'information' AFTER precautions"
      );
      done.push('colonne traitement.categorie');
    }
    if (!(await hasColumn('traitement', 'priorite'))) {
      await q('ALTER TABLE traitement ADD COLUMN priorite TINYINT UNSIGNED NOT NULL DEFAULT 1 AFTER categorie');
      done.push('colonne traitement.priorite');
    }
    if (!(await hasColumn('traitement', 'date_creation'))) {
      await q('ALTER TABLE traitement ADD COLUMN date_creation DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP AFTER statut_validation');
      done.push('colonne traitement.date_creation');
    }
    if (!(await hasColumn('traitement', 'date_modification'))) {
      await q(
        'ALTER TABLE traitement ADD COLUMN date_modification DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP AFTER date_creation'
      );
      done.push('colonne traitement.date_modification');
    }

    if (!(await hasIndex('traitement', 'idx_traitement_maladie'))) {
      await q('ALTER TABLE traitement ADD KEY idx_traitement_maladie (id_maladie, statut_validation)');
      done.push('index idx_traitement_maladie');
    }
    if (!(await hasConstraint('traitement', 'fk_traitement_maladie'))) {
      await q(
        'ALTER TABLE traitement ADD CONSTRAINT fk_traitement_maladie FOREIGN KEY (id_maladie) REFERENCES maladie (id_maladie) ON DELETE SET NULL ON UPDATE CASCADE'
      );
      done.push('clé étrangère fk_traitement_maladie');
    }
    if (!(await hasConstraint('traitement', 'ck_traitement_priorite'))) {
      await q('ALTER TABLE traitement ADD CONSTRAINT ck_traitement_priorite CHECK (priorite BETWEEN 1 AND 3)');
      done.push('contrainte ck_traitement_priorite');
    }

    if (done.length) console.log(`Base "${dbName}" mise à jour :\n - ${done.join('\n - ')}`);
    else console.log(`Base "${dbName}" déjà à jour : rien à faire.`);
    const [{ n: users }] = await q('SELECT COUNT(*) AS n FROM utilisateur');
    const [{ n: fiches }] = await q('SELECT COUNT(*) AS n FROM traitement');
    console.log(`Données conservées : ${users} compte(s), ${fiches} fiche(s).`);
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('Échec de la migration :', err.code || '', err.message);
  process.exit(1);
});
