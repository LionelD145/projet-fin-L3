// Validation des données reçues (côté serveur, quoi que vérifie déjà le frontend).
import { z } from 'zod';
import { HttpError } from '../utils/httpError.js';

// Retire espaces, points et tirets : "01 02-03.04.05" -> "0102030405".
export function normalizePhone(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\s.\-()]/g, '');
}

const telephone = z
  .string({ required_error: 'Le numéro de téléphone est obligatoire.' })
  .transform(normalizePhone)
  .refine((v) => /^\+?\d{8,15}$/.test(v), 'Numéro de téléphone invalide (8 à 15 chiffres).');

const nom = z
  .string({ required_error: 'Le nom est obligatoire.' })
  .trim()
  .min(2, 'Le nom doit comporter au moins 2 caractères.')
  .max(120, 'Le nom est trop long (120 caractères maximum).');

const email = z
  .union([z.string().trim().email('Adresse e-mail invalide.').max(255), z.literal(''), z.null()])
  .optional()
  .transform((v) => (v ? v : null));

// bcrypt ne tient compte que des 72 premiers octets : on limite donc la longueur.
export const password = z
  .string({ required_error: 'Le mot de passe est obligatoire.' })
  .min(8, 'Le mot de passe doit comporter au moins 8 caractères.')
  .max(72, 'Le mot de passe est trop long (72 caractères maximum).')
  .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), 'Le mot de passe doit contenir au moins une lettre et un chiffre.');

// .strict() : tout champ inattendu (par exemple "role") provoque un refus explicite.
export const registerSchema = z.object({ nom, telephone, email, mot_de_passe: password }).strict();

// Inscription d'un agent : mêmes champs qu'un producteur. Le rôle n'est pas lu dans la requête :
// la route elle-même décide (AGENT, en attente de validation par un administrateur).
export const registerAgentSchema = registerSchema;

export const loginSchema = z
  .object({
    telephone,
    mot_de_passe: z.string({ required_error: 'Le mot de passe est obligatoire.' }).min(1).max(200),
  })
  .strict();

export const profileUpdateSchema = z.object({ nom, email }).strict();

export const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
  resultat: z.enum(['sain_selon_modele', 'suspicion_swollen_shoot', 'indetermine']).optional(),
  etat: z.enum(['pending', 'processing', 'completed', 'error']).optional(),
  type: z.enum(['suspicion', 'indetermine', 'erreur']).optional(),
  statut: z.enum(['brouillon', 'validee', 'retiree']).optional(),
});

// Gestion des agents par l'administrateur.
export const adminAgentsQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
  statut: z.enum(['en_attente', 'actif', 'desactive', 'refusee']).optional(),
});

export const agentDecisionSchema = z
  .object({ action: z.enum(['valider', 'refuser', 'desactiver', 'reactiver']) })
  .strict();

// ---------------------------------------------------------------------
// Système de recommandation : fiches agronomiques
// ---------------------------------------------------------------------
export const CATEGORIES_FICHE = ['prevention', 'surveillance', 'action', 'information'];
export const STATUTS_FICHE = ['brouillon', 'validee', 'retiree'];

const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date attendue au format AAAA-MM-JJ.')
  .refine((v) => {
    const d = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
  }, 'Cette date n’existe pas.');

const nullableText = (max, message) =>
  z
    .union([z.string().trim().max(max, message), z.literal(''), z.null()])
    .optional()
    .transform((v) => (v ? v : null));

const nullableDate = z
  .union([dateOnly, z.literal(''), z.null()])
  .optional()
  .transform((v) => (v ? v : null));

const nullableMaladie = z
  .union([z.null(), z.literal(''), z.coerce.number().int().positive('Maladie invalide.')])
  .optional()
  .transform((v) => (v === null || v === '' || v === undefined ? null : Number(v)));

const ficheFields = {
  titre: z
    .string({ required_error: 'Le titre est obligatoire.' })
    .trim()
    .min(4, 'Le titre doit comporter au moins 4 caractères.')
    .max(200, 'Le titre est trop long (200 caractères maximum).'),
  description: z
    .string({ required_error: 'La description est obligatoire.' })
    .trim()
    .min(10, 'La description doit comporter au moins 10 caractères.')
    .max(5000, 'La description est trop longue (5000 caractères maximum).'),
  precautions: nullableText(2000, 'Les précautions sont trop longues (2000 caractères maximum).'),
  categorie: z.enum(CATEGORIES_FICHE, { errorMap: () => ({ message: 'Catégorie inconnue.' }) }),
  priorite: z.coerce
    .number()
    .int()
    .min(1, 'La priorité doit être comprise entre 1 et 3.')
    .max(3, 'La priorité doit être comprise entre 1 et 3.'),
  id_maladie: nullableMaladie,
  source_reference: nullableText(500, 'La source est trop longue (500 caractères maximum).'),
  date_validation: nullableDate,
};

export const ficheCreateSchema = z
  .object({
    ...ficheFields,
    categorie: ficheFields.categorie.default('information'),
    priorite: ficheFields.priorite.default(1),
    statut_validation: z.enum(['brouillon', 'validee']).default('brouillon'),
  })
  .strict();

export const ficheUpdateSchema = z.object(ficheFields).partial().strict();

// Transitions de statut d'une fiche : décision explicite, jamais un simple champ libre.
export const ficheDecisionSchema = z.object({ action: z.enum(['valider', 'retirer', 'brouillon']) }).strict();

// Consultation des fiches (producteur, agent, administrateur).
export const fichesQuerySchema = z.object({
  statut: z.enum(STATUTS_FICHE).optional(),
  categorie: z.enum(CATEGORIES_FICHE).optional(),
  maladie: z.coerce.number().int().positive('Maladie invalide.').optional(),
  q: z.string().trim().max(80, 'Recherche trop longue (80 caractères maximum).').optional(),
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

export function validate(schema, data) {
  const result = schema.safeParse(data);
  if (!result.success) {
    const details = {};
    for (const issue of result.error.issues) {
      const key = issue.path.join('.') || '_';
      if (!details[key]) details[key] = issue.message;
    }
    const first = Object.values(details)[0];
    throw new HttpError(400, 'DONNEES_INVALIDES', first || 'Données invalides.', details);
  }
  return result.data;
}
