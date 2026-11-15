import bcrypt from 'bcryptjs';
import { pool } from '../config/db.js';
import { env } from '../config/env.js';
import { HttpError } from '../utils/httpError.js';
import { toUserDto } from '../utils/serializers.js';
import { issueSession, clearSession } from '../middlewares/auth.js';
import { validate, registerSchema, registerAgentSchema, loginSchema, profileUpdateSchema } from '../validators/schemas.js';

// Hash factice : sert à faire le même travail de comparaison quand le numéro n'existe pas,
// pour ne pas révéler par le temps de réponse si un compte existe.
const DUMMY_HASH = bcrypt.hashSync('mot-de-passe-factice-0', env.bcryptRounds);

function handleDuplicate(err) {
  if (err.code === 'ER_DUP_ENTRY') {
    if (String(err.message).includes('uq_utilisateur_telephone')) {
      return new HttpError(409, 'TELEPHONE_DEJA_UTILISE', 'Ce numéro de téléphone est déjà associé à un compte.');
    }
    if (String(err.message).includes('uq_utilisateur_email')) {
      return new HttpError(409, 'EMAIL_DEJA_UTILISE', 'Cette adresse e-mail est déjà associée à un compte.');
    }
  }
  return err;
}

export async function register(req, res) {
  const data = validate(registerSchema, req.body);
  const hash = await bcrypt.hash(data.mot_de_passe, env.bcryptRounds);
  let insertId;
  try {
    // Le rôle n'est JAMAIS lu dans la requête : toute inscription publique crée un PRODUCTEUR.
    const [result] = await pool.query(
      "INSERT INTO utilisateur (nom, telephone, email, mot_de_passe_hash, role) VALUES (?, ?, ?, ?, 'PRODUCTEUR')",
      [data.nom, data.telephone, data.email, hash]
    );
    insertId = result.insertId;
  } catch (err) {
    throw handleDuplicate(err);
  }
  const [rows] = await pool.query(
    'SELECT id_utilisateur, nom, telephone, email, role, date_creation FROM utilisateur WHERE id_utilisateur = ?',
    [insertId]
  );
  issueSession(res, rows[0]);
  res.status(201).json({ data: { user: toUserDto(rows[0]) } });
}

// Inscription publique d'un AGENT. Le compte est créé « en_attente » : aucune session n'est ouverte
// et la connexion reste refusée tant qu'un administrateur n'a pas validé la demande.
export async function registerAgent(req, res) {
  const data = validate(registerAgentSchema, req.body);
  const hash = await bcrypt.hash(data.mot_de_passe, env.bcryptRounds);
  try {
    await pool.query(
      "INSERT INTO utilisateur (nom, telephone, email, mot_de_passe_hash, role, statut_validation) VALUES (?, ?, ?, ?, 'AGENT', 'en_attente')",
      [data.nom, data.telephone, data.email, hash]
    );
  } catch (err) {
    throw handleDuplicate(err);
  }
  res.status(201).json({
    data: {
      statut_validation: 'en_attente',
      message:
        "Votre demande d'inscription est enregistrée. Un administrateur doit la valider avant que vous puissiez vous connecter.",
    },
  });
}

export async function login(req, res) {
  const data = validate(loginSchema, req.body);
  const [rows] = await pool.query(
    'SELECT id_utilisateur, nom, telephone, email, role, actif, statut_validation, mot_de_passe_hash, date_creation FROM utilisateur WHERE telephone = ?',
    [data.telephone]
  );
  const user = rows[0];
  const ok = await bcrypt.compare(data.mot_de_passe, user ? user.mot_de_passe_hash : DUMMY_HASH);
  // Même message pour "numéro inconnu", "mauvais mot de passe" et "compte désactivé".
  if (!user || !ok || !user.actif) {
    throw new HttpError(401, 'IDENTIFIANTS_INCORRECTS', 'Numéro de téléphone ou mot de passe incorrect.');
  }
  // Ces deux messages ne sont donnés qu'à quelqu'un qui connaît le bon mot de passe : ils ne
  // permettent donc pas de deviner quels numéros ont un compte.
  if (user.statut_validation === 'en_attente') {
    throw new HttpError(403, 'COMPTE_EN_ATTENTE', "Votre inscription est en attente de validation par un administrateur. Vous pourrez vous connecter dès qu'elle sera acceptée.");
  }
  if (user.statut_validation === 'refusee') {
    throw new HttpError(403, 'COMPTE_REFUSE', "Votre demande d'inscription n'a pas été acceptée. Contactez l'administrateur pour en savoir plus.");
  }
  issueSession(res, user);
  res.json({ data: { user: toUserDto(user) } });
}

export function logout(req, res) {
  clearSession(res);
  res.json({ data: { message: 'Vous êtes déconnecté.' } });
}

export function me(req, res) {
  res.json({ data: { user: toUserDto(req.user) } });
}

// Seuls le nom et l'e-mail sont modifiables. Le schéma est "strict" : un champ "role",
// "telephone" ou autre est refusé avec une erreur 400.
export async function updateMe(req, res) {
  const data = validate(profileUpdateSchema, req.body);
  try {
    await pool.query('UPDATE utilisateur SET nom = ?, email = ? WHERE id_utilisateur = ?', [
      data.nom,
      data.email,
      req.user.id_utilisateur,
    ]);
  } catch (err) {
    throw handleDuplicate(err);
  }
  const [rows] = await pool.query(
    'SELECT id_utilisateur, nom, telephone, email, role, date_creation FROM utilisateur WHERE id_utilisateur = ?',
    [req.user.id_utilisateur]
  );
  res.json({ data: { user: toUserDto(rows[0]) } });
}
