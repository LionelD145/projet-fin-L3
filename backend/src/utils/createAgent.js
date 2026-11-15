// Crée un compte AGENT (les agents ne peuvent pas s'inscrire eux-mêmes depuis le site).
// Utilisation :
//   npm run agent:create -- "Nom Prénom" 0102030405 "MotDePasse1"
// Attention : le mot de passe tapé dans la commande peut rester dans l'historique du terminal.
// Faites-le changer ou utilisez un mot de passe temporaire.
import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { pool } from '../config/db.js';
import { normalizePhone, password as passwordSchema } from '../validators/schemas.js';

const [nom, telRaw, motDePasse] = process.argv.slice(2);

async function main() {
  if (!nom || !telRaw || !motDePasse) {
    console.error('Usage : npm run agent:create -- "Nom Prénom" 0102030405 "MotDePasse1"');
    process.exit(1);
  }
  const telephone = normalizePhone(telRaw);
  if (!/^\+?\d{8,15}$/.test(telephone)) throw new Error('Numéro de téléphone invalide.');
  const pwd = passwordSchema.safeParse(motDePasse);
  if (!pwd.success) throw new Error(pwd.error.issues[0].message);

  const hash = await bcrypt.hash(motDePasse, env.bcryptRounds);
  await pool.query(
    "INSERT INTO utilisateur (nom, telephone, mot_de_passe_hash, role) VALUES (?, ?, ?, 'AGENT')",
    [nom.trim(), telephone, hash]
  );
  console.log(`Compte AGENT créé pour ${nom.trim()} (${telephone}).`);
}

main()
  .catch((err) => {
    console.error('Échec :', err.code === 'ER_DUP_ENTRY' ? 'ce numéro existe déjà.' : err.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
