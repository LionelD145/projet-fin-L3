// Crée la base de données et les 5 tables à partir de database/schema.sql.
// Utilisation :
//   npm run db:init                 -> crée la base et les tables
//   npm run db:init -- --seed       -> crée aussi les données de démonstration
//   npm run db:init -- --seed-only  -> charge seulement les données de démonstration
//
// Ce script évite d'avoir besoin de la commande "mysql" dans le PATH de Windows.
import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const dbDir = path.resolve(__dirname, '../../../database');

const args = process.argv.slice(2);
const seedOnly = args.includes('--seed-only');
const withSeed = args.includes('--seed') || seedOnly;

const dbName = process.env.DB_NAME || 'coopagri_aza';
if (!/^[A-Za-z0-9_]+$/.test(dbName)) {
  console.error('DB_NAME invalide : uniquement lettres, chiffres et underscore.');
  process.exit(1);
}

function readSql(file) {
  // Le fichier SQL utilise le nom par défaut "coopagri_aza" ; on le remplace par DB_NAME.
  return fs.readFileSync(path.join(dbDir, file), 'utf8').replaceAll('coopagri_aza', dbName);
}

async function main() {
  if (process.env.NODE_ENV === 'production' && withSeed) {
    console.error('Refus : les données de démonstration ne doivent pas être chargées en production.');
    process.exit(1);
  }
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    multipleStatements: true,
  });
  try {
    if (!seedOnly) {
      await conn.query(readSql('schema.sql'));
      console.log(`Base "${dbName}" et tables créées (ou déjà existantes).`);
    }
    if (withSeed) {
      await conn.query(readSql('seed.sql'));
      console.log('Données de démonstration chargées (comptes fictifs, mot de passe : Demo#2026).');
    }
    const [rows] = await conn.query(
      'SELECT table_name AS t FROM information_schema.tables WHERE table_schema = ? ORDER BY table_name',
      [dbName]
    );
    console.log('Tables présentes :', rows.map((r) => r.t || r.TABLE_NAME).join(', '));
  } finally {
    await conn.end();
  }
}

main().catch((err) => {
  console.error('Échec :', err.code || '', err.message);
  process.exit(1);
});
