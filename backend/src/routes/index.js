// Assemblage de toutes les routes de l'API.
// Rôles autorisés : voir chaque ligne ; la règle est appliquée côté serveur par requireRole().
import { Router } from 'express';
import { env } from '../config/env.js';
import { asyncHandler as h } from '../utils/httpError.js';
import { authenticate, requireRole } from '../middlewares/auth.js';
import { receiveImage } from '../middlewares/upload.js';
import { getAiStatus } from '../services/ai/aiService.js';
import * as auth from '../controllers/authController.js';
import * as diag from '../controllers/diagnosticController.js';
import * as agent from '../controllers/agentController.js';
import * as reco from '../controllers/recommendationController.js';
import * as dash from '../controllers/dashboardController.js';
import * as admin from '../controllers/adminController.js';
import * as adminFiche from '../controllers/ficheAdminController.js';

export function buildRouter(limiters) {
  const router = Router();
  const producer = [authenticate, requireRole('PRODUCTEUR')];
  const agentOnly = [authenticate, requireRole('AGENT')];
  const adminOnly = [authenticate, requireRole('ADMIN')];
  // Référentiel des conseils : rédigé par les agents, supervisé par les administrateurs.
  const ficheManagers = [authenticate, requireRole('AGENT', 'ADMIN')];

  // --- Authentification -------------------------------------------------
  router.post('/auth/register', limiters.authIp, h(auth.register)); // public
  router.post('/auth/register-agent', limiters.authIp, limiters.agentSignup, h(auth.registerAgent)); // public : agent en attente de validation
  router.post('/auth/login', limiters.authIp, limiters.login, h(auth.login)); // public
  router.post('/auth/logout', auth.logout); // public (efface simplement le cookie)
  router.get('/auth/me', authenticate, auth.me); // connecté
  router.patch('/auth/me', authenticate, h(auth.updateMe)); // connecté : nom et e-mail uniquement

  // --- État du service d'IA (pour que l'interface affiche le bon message) ---
  router.get('/ai/status', authenticate, (req, res) =>
    res.json({ data: { ...getAiStatus(), max_upload_mb: Math.round((env.maxUploadBytes / 1024 / 1024) * 100) / 100 } })
  );

  // --- Diagnostics : PRODUCTEUR, uniquement les siens ------------------------
  router.post('/diagnostics', ...producer, limiters.upload, receiveImage, h(diag.createDiagnostic));
  router.get('/diagnostics', ...producer, h(diag.listDiagnostics));
  router.get('/diagnostics/:id', ...producer, h(diag.getDiagnostic));
  router.get('/diagnostics/:id/image', ...producer, h(diag.getDiagnosticImage));
  router.get('/diagnostics/:id/recommendations', ...producer, h(diag.getDiagnosticRecommendations));

  // --- Espace AGENT : diagnostics à suivre (lecture seule) -------------------
  router.get('/agent/diagnostics', ...agentOnly, h(agent.listFlaggedDiagnostics));
  router.get('/agent/diagnostics/:id', ...agentOnly, h(agent.getFlaggedDiagnostic));
  router.get('/agent/diagnostics/:id/image', ...agentOnly, h(agent.getFlaggedDiagnosticImage));

  // --- Fiches de recommandations : PRODUCTEUR (validées) / AGENT (toutes) -----
  router.get('/recommendations', authenticate, requireRole('PRODUCTEUR', 'AGENT'), h(reco.listFiches));

  // --- Tableaux de bord --------------------------------------------------
  router.get('/dashboard/producer', ...producer, h(dash.producerDashboard));
  router.get('/dashboard/agent', ...agentOnly, h(dash.agentDashboard));

  // --- Espace ADMINISTRATEUR : comptes des agents et référentiel de recommandations ----------
  // L'administrateur ne voit toujours ni les diagnostics ni les photos des producteurs ; il
  // gère les comptes des agents et le contenu du référentiel agronomique.
  router.get('/admin/summary', ...adminOnly, h(admin.summary));
  router.get('/admin/agents', ...adminOnly, h(admin.listAgents));
  router.patch('/admin/agents/:id', ...adminOnly, h(admin.decideAgent));

  // Fiches de recommandation : lecture, création, modification et décisions de validation.
  // (Les routes fixes /summary et /maladies sont déclarées avant /:id.)
  router.get('/admin/fiches/summary', ...ficheManagers, h(adminFiche.summary));
  router.get('/admin/fiches', ...ficheManagers, h(adminFiche.listFiches));
  router.post('/admin/fiches', ...ficheManagers, h(adminFiche.createFiche));
  router.get('/admin/fiches/:id', ...ficheManagers, h(adminFiche.getFiche));
  router.patch('/admin/fiches/:id', ...ficheManagers, h(adminFiche.updateFiche));
  router.post('/admin/fiches/:id/decision', ...ficheManagers, h(adminFiche.decideFiche));
  router.get('/admin/maladies', ...ficheManagers, h(adminFiche.listMaladies));

  return router;
}
