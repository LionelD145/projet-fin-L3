// Pool de connexions MySQL. Toutes les requêtes du projet utilisent des paramètres "?" :
// les valeurs ne sont jamais collées dans le texte SQL (protection contre l'injection SQL).
import mysql from 'mysql2/promise';
import { env } from './env.js';

export const pool = mysql.createPool({
  host: env.db.host,
  port: env.db.port,
  user: env.db.user,
  password: env.db.password,
  database: env.db.database,
  waitForConnections: true,
  connectionLimit: 10,
  charset: 'utf8mb4',
  timezone: 'Z', // les dates JavaScript sont lues/écrites en UTC
});

// Chaque connexion travaille en UTC pour éviter les décalages d'heure.
pool.pool.on('connection', (connection) => {
  connection.query("SET time_zone = '+00:00'");
});

export async function pingDb() {
  await pool.query('SELECT 1');
}
