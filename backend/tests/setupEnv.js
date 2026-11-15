// À importer en PREMIER dans chaque fichier de test : règle l'environnement avant que
// l'application ne lise sa configuration.
// Les tests utilisent une base séparée ("<DB_NAME>_test") et un dossier d'images séparé :
// vos données de développement ne sont jamais touchées.
import 'dotenv/config';

process.env.NODE_ENV = 'test';
process.env.DB_NAME = `${(process.env.DB_NAME || 'coopagri_aza').replace(/_test$/, '')}_test`;
process.env.JWT_SECRET = 'cle-de-test-uniquement-0123456789-abcdefghijklmnop';
process.env.BCRYPT_ROUNDS = '4'; // rapide pour les tests
process.env.UPLOAD_DIR = 'uploads_test';
process.env.MAX_UPLOAD_MB = '0.002'; // ~2 Ko : permet de tester facilement le refus d'une image trop lourde
process.env.LOG_LEVEL = 'silent';
process.env.LOGIN_MAX_ATTEMPTS = '5';
process.env.UPLOAD_MAX_PER_HOUR = '1000'; // plafond relevé pour les tests ; le limiteur a son propre test
process.env.AI_MODE = 'real';
process.env.AI_API_URL = '';
process.env.AI_API_KEY = '';
process.env.AI_LABELS_SWOLLEN = '';
process.env.AI_LABELS_HEALTHY = '';
process.env.COOKIE_SECURE = 'false';
