// Réception sécurisée des images.
// 1. multer garde le fichier en mémoire (rien n'est écrit sur disque tant qu'il n'est pas validé).
// 2. On vérifie le type MIME déclaré, la taille, puis la "signature" réelle du fichier
//    (les premiers octets), car le type MIME envoyé par le navigateur peut être falsifié.
// 3. Le nom du fichier enregistré est généré par le serveur (UUID) : le nom d'origine est ignoré.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import multer from 'multer';
import { env } from '../config/env.js';
import { HttpError } from '../utils/httpError.js';

export const ALLOWED_MIME = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export const FILENAME_PATTERN = /^[0-9a-f-]{36}\.(jpg|png|webp)$/;

const multerInstance = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: env.maxUploadBytes, files: 1, fields: 5 },
  fileFilter(req, file, cb) {
    if (!ALLOWED_MIME[file.mimetype]) {
      return cb(new HttpError(415, 'TYPE_FICHIER_REFUSE', 'Format refusé. Envoyez une image JPEG, PNG ou WebP.'));
    }
    cb(null, true);
  },
});

export const receiveImage = multerInstance.single('image');

// Détecte le vrai format à partir des premiers octets.
export function detectImageType(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.subarray(0, 4).toString('ascii') === 'RIFF' && buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return 'image/webp';
  }
  return null;
}

// Valide le fichier reçu et retourne { buffer, mimeType, ext }.
export function validateUploadedFile(file) {
  if (!file) {
    throw new HttpError(400, 'IMAGE_MANQUANTE', 'Aucune image reçue. Sélectionnez une photographie.');
  }
  const detected = detectImageType(file.buffer);
  if (!detected || detected !== file.mimetype) {
    throw new HttpError(
      422,
      'IMAGE_ILLISIBLE',
      "Ce fichier n'est pas une image lisible ou son contenu ne correspond pas à son format. Essayez une autre photographie."
    );
  }
  return { buffer: file.buffer, mimeType: detected, ext: ALLOWED_MIME[detected] };
}

export async function ensureUploadDir() {
  await fs.mkdir(env.uploadDir, { recursive: true });
}

// Écrit l'image sous un nom aléatoire. Retourne le nom du fichier (celui stocké en base).
export async function storeImage({ buffer, ext }) {
  await ensureUploadDir();
  const filename = `${crypto.randomUUID()}.${ext}`;
  await fs.writeFile(path.join(env.uploadDir, filename), buffer, { flag: 'wx', mode: 0o600 });
  return filename;
}

export async function removeImage(filename) {
  if (!FILENAME_PATTERN.test(filename)) return;
  await fs.rm(path.join(env.uploadDir, filename), { force: true });
}

// Chemin absolu sûr (empêche toute sortie du dossier d'images, p. ex. avec "../").
export function resolveImagePath(filename) {
  if (!FILENAME_PATTERN.test(filename)) return null;
  const abs = path.resolve(env.uploadDir, filename);
  return abs.startsWith(path.resolve(env.uploadDir) + path.sep) ? abs : null;
}
