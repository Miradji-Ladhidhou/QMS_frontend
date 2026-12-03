import { lazy, Suspense, useEffect, useLayoutEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { supabase } from './lib/supabase.js';
import { CurrentUserProvider } from './lib/CurrentUserProvider.jsx';
import { TenantProvider } from './lib/TenantProvider.jsx';
import { MenuVisibilityProvider } from './lib/MenuVisibilityProvider.jsx';
import { UsersProvider } from './lib/UsersProvider.jsx';
import Layout from './components/Layout.jsx';
import Landing from './pages/Landing.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import ForgotPassword from './pages/ForgotPassword.jsx';
import ResetPassword from './pages/ResetPassword.jsx';
import LegalTerms from './pages/LegalTerms.jsx';
import LegalPrivacy from './pages/LegalPrivacy.jsx';
import LegalNotice from './pages/LegalNotice.jsx';
import CookieNotice from './components/CookieNotice.jsx';
import Maintenance from './pages/Maintenance.jsx';

// Chargées à la demande plutôt qu'au démarrage : ces ~26 pages ne sont utiles qu'une fois
// connecté, et une session ne visite jamais qu'une poignée d'entre elles — les regrouper dans
// le bundle initial (1,3 Mo avant ce changement, voir l'audit) pénalise le premier chargement
// de TOUT le monde (y compris la page vitrine publique, chargée eagerly ci-dessus) pour un
// gain que seule une fraction des visiteurs (déjà connectés) utilise réellement.
const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));
const ProblemResolutionGuide = lazy(() => import('./pages/ProblemResolutionGuide.jsx'));
const LiensUtiles = lazy(() => import('./pages/LiensUtiles.jsx'));
const Planning = lazy(() => import('./pages/Planning.jsx'));
// Documents.jsx, MyApprovals.jsx et QualityPolicy.jsx ne sont plus chargées
// directement en tant que routes : elles sont maintenant trois onglets assemblés par
// DocumentsHub.jsx (fusion des menus "Documents"/"Mes approbations"/"Politique
// qualité", voir Layout.jsx), et lazy-importées depuis ce fichier-là.
const Documents = lazy(() => import('./pages/Documents.jsx'));
// Registres documentaires : module séparé de la bibliothèque (anciennement onglet
// ?tab=registers de Documents.jsx, qui redirige encore les vieux liens vers /registers).
const Registers = lazy(() => import('./pages/Registers.jsx'));
const MyApprovals = lazy(() => import('./pages/MyApprovals.jsx'));
const QualityPolicy = lazy(() => import('./pages/QualityPolicy.jsx'));
const DocumentDetail = lazy(() => import('./pages/DocumentDetail.jsx'));
// Capas.jsx, Pdca.jsx et Qqoqccp.jsx ne sont plus chargées directement en tant que routes :
// elles sont maintenant trois onglets assemblés par ImprovementActions.jsx (fusion des menus
// "CAPA"/"PDCA"/"QQOQCCP" en "Actions d'amélioration", voir Layout.jsx), et lazy-importées
// depuis ce fichier-là.
const Capas = lazy(() => import('./pages/Capas.jsx'));
const Pdca = lazy(() => import('./pages/Pdca.jsx'));
const Qqoqccp = lazy(() => import('./pages/Qqoqccp.jsx'));
const CapaDetail = lazy(() => import('./pages/CapaDetail.jsx'));
// Trainings.jsx et Employees.jsx ne sont plus chargées directement en tant que routes : elles
// sont maintenant deux onglets assemblés par HumanResources.jsx (fusion des menus "Formations"/
// "Personnel" en "Ressources humaines", voir Layout.jsx), et lazy-importées depuis ce
// fichier-là. /trainings/matrix reste une route séparée, inchangée.
const Trainings = lazy(() => import('./pages/Trainings.jsx'));
const TrainingDetail = lazy(() => import('./pages/TrainingDetail.jsx'));
const Employees = lazy(() => import('./pages/Employees.jsx'));
const PublicQuiz = lazy(() => import('./pages/PublicQuiz.jsx'));
const GuestShare = lazy(() => import('./pages/GuestShare.jsx'));
const Shares = lazy(() => import('./pages/Shares.jsx'));
const SkillMatrix = lazy(() => import('./pages/SkillMatrix.jsx'));
const Kpis = lazy(() => import('./pages/Kpis.jsx'));
const KpiDetail = lazy(() => import('./pages/KpiDetail.jsx'));
const QqoqccpDetail = lazy(() => import('./pages/QqoqccpDetail.jsx'));
// Audits.jsx et ManagementReviews.jsx ne sont plus chargées directement en tant que routes :
// elles sont maintenant deux onglets assemblés par QmsOversight.jsx (fusion des menus "Audits
// internes"/"Revues de direction" en "Pilotage du SMQ", voir Layout.jsx), et lazy-importées
// depuis ce fichier-là.
const Audits = lazy(() => import('./pages/Audits.jsx'));
const ManagementReviews = lazy(() => import('./pages/ManagementReviews.jsx'));
const AuditDetail = lazy(() => import('./pages/AuditDetail.jsx'));
const ManagementReviewDetail = lazy(() => import('./pages/ManagementReviewDetail.jsx'));
// Complaints.jsx et CustomerSatisfaction.jsx ne sont plus chargées directement en tant que
// routes : elles sont maintenant deux onglets assemblés par CustomerFeedback.jsx (fusion des
// deux menus "Réclamations clients"/"Satisfaction client" en un seul, voir Layout.jsx), et
// lazy-importées depuis ce fichier-là plutôt que d'ici.
const Complaints = lazy(() => import('./pages/Complaints.jsx'));
const CustomerSatisfaction = lazy(() => import('./pages/CustomerSatisfaction.jsx'));
const ComplaintDetail = lazy(() => import('./pages/ComplaintDetail.jsx'));
// Risks.jsx et Haccp.jsx ne sont plus chargées directement en tant que routes : elles sont
// maintenant deux onglets assemblés par RiskManagement.jsx (fusion des menus "Registre des
// risques"/"HACCP" en "Gestion des risques", voir Layout.jsx), et lazy-importées depuis ce
// fichier-là.
const Risks = lazy(() => import('./pages/Risks.jsx'));
const Haccp = lazy(() => import('./pages/Haccp.jsx'));
const RiskDetail = lazy(() => import('./pages/RiskDetail.jsx'));
// Accidents.jsx et NonconformingOutputs.jsx ne sont plus chargées directement en tant que
// routes : elles sont maintenant deux onglets assemblés par Incidents.jsx (fusion des menus
// "Accidents du travail"/"Non-conformités produit/service" en "Signalements", voir
// Layout.jsx), et lazy-importées depuis ce fichier-là.
const Accidents = lazy(() => import('./pages/Accidents.jsx'));
const NonconformingOutputs = lazy(() => import('./pages/NonconformingOutputs.jsx'));
const AccidentDetail = lazy(() => import('./pages/AccidentDetail.jsx'));
const PdcaDetail = lazy(() => import('./pages/PdcaDetail.jsx'));
const NonconformingOutputDetail = lazy(() => import('./pages/NonconformingOutputDetail.jsx'));
const CustomerSatisfactionDetail = lazy(() => import('./pages/CustomerSatisfactionDetail.jsx'));
const HaccpDetail = lazy(() => import('./pages/HaccpDetail.jsx'));
const HaccpToday = lazy(() => import('./pages/HaccpToday.jsx'));
const ModuleKpis = lazy(() => import('./pages/ModuleKpis.jsx'));
const Suppliers = lazy(() => import('./pages/Suppliers.jsx'));
const SupplierDetail = lazy(() => import('./pages/SupplierDetail.jsx'));
const Settings = lazy(() => import('./pages/Settings.jsx'));
const Services = lazy(() => import('./pages/Services.jsx'));
const GettingStarted = lazy(() => import('./pages/GettingStarted.jsx'));
const SuperAdmin = lazy(() => import('./pages/SuperAdmin.jsx'));

function RouteFallback() {
  return (
    <div className="flex min-h-[50vh] items-center justify-center">
      <p className="text-sm text-slate-400">Chargement...</p>
    </div>
  );
}

function ScrollToTop() {
  const { pathname } = useLocation();

  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return null;
}

function AppRoutes() {
  const [session, setSession] = useState(undefined);
  const { pathname } = useLocation();
  const isGuestPath = pathname.startsWith('/guest/');

  useEffect(() => {
    function preventModalBackdropDismiss(event) {
      const target = event.target;
      if (!(target instanceof HTMLElement)) return;

      const isModalBackdrop =
        target.classList.contains('fixed') &&
        target.classList.contains('inset-0') &&
        ['z-50', 'z-[60]', 'z-[70]'].some((className) => target.classList.contains(className));

      if (isModalBackdrop) event.stopPropagation();
    }

    document.addEventListener('click', preventModalBackdropDismiss, true);
    return () => document.removeEventListener('click', preventModalBackdropDismiss, true);
  }, []);

  useEffect(() => {
    if (isGuestPath) return undefined;

    supabase.auth.getSession().then(({ data }) => setSession(data.session));

    const { data: listener } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
    });

    return () => listener.subscription.unsubscribe();
  }, [isGuestPath]);

  if (isGuestPath) {
    return (
      <Suspense fallback={<RouteFallback />}>
        <Routes>
          <Route path="/guest/:token" element={<GuestShare />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    );
  }

  if (session === undefined) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <p className="text-slate-500">Chargement...</p>
      </div>
    );
  }

  // Deux arbres de routes distincts plutôt qu'un ProtectedRoute qui redirige : non connecté,
  // "/" est la page publique (vitrine) ; connecté, "/" est le tableau de bord de l'app. Aucun
  // chemin interne existant (/documents, /capas/:id, etc.) n'est modifié par ce choix.
  return (
    <>
      <ScrollToTop />
      <CookieNotice />
      <Suspense fallback={<RouteFallback />}>
        {session ? (
          // Un seul GET /users me, /tenant et /tenant/menu pour toute la session (voir
          // CurrentUserProvider.jsx, TenantProvider.jsx, MenuVisibilityProvider.jsx) : avant,
          // chaque page (et Layout.jsx lui-même) refaisait indépendamment ces 3 appels à chaque
          // montage, donc à chaque navigation — c'était la première cause des pages qui
          // "saccadaient" au chargement (bug réel constaté).
          <CurrentUserProvider>
            <TenantProvider>
              <MenuVisibilityProvider>
                <UsersProvider>
                  <Routes>
                    <Route path="/login" element={<Navigate to="/" replace />} />
                    <Route path="/register" element={<Navigate to="/" replace />} />
                    <Route path="/reset-password" element={<ResetPassword />} />
                    <Route path="/maintenance" element={<Maintenance />} />
                    <Route path="/legal/cgu" element={<LegalTerms />} />
                    <Route path="/legal/confidentialite" element={<LegalPrivacy />} />
                    <Route path="/legal/mentions-legales" element={<LegalNotice />} />
                    {/* Lien de QCM reçu par email : ouvert sans compte, mais disponible aussi quand la
                        personne est déjà connectée (même page, jamais redirigée vers le tableau de bord). */}
                    <Route path="/quiz/:token" element={<PublicQuiz />} />
                    <Route path="/super-admin" element={<SuperAdmin />} />
                    <Route path="/" element={<Layout />}>
                      <Route index element={<Dashboard />} />
                      <Route path="guide-resolution" element={<ProblemResolutionGuide />} />
                      <Route path="liens-utiles" element={<LiensUtiles />} />
                      <Route path="planning" element={<Planning />} />
                      <Route path="documents" element={<Documents />} />
                      <Route path="documents/:id" element={<DocumentDetail />} />
                      <Route path="registers" element={<Registers />} />
                      <Route path="capas" element={<Capas />} />
                      <Route path="capas/:id" element={<CapaDetail />} />
                      <Route path="complaints" element={<Complaints />} />
                      <Route path="complaints/:id" element={<ComplaintDetail />} />
                      <Route path="trainings" element={<Trainings />} />
                      <Route path="trainings/matrix" element={<SkillMatrix />} />
                      <Route path="trainings/:id" element={<TrainingDetail />} />
                      <Route path="kpis" element={<Kpis />} />
                      <Route path="kpis/modules" element={<ModuleKpis />} />
                      <Route path="kpis/:id" element={<KpiDetail />} />
                      <Route path="qqoqccp" element={<Qqoqccp />} />
                      <Route path="qqoqccp/:id" element={<QqoqccpDetail />} />
                      <Route path="audits" element={<Audits />} />
                      <Route path="audits/:id" element={<AuditDetail />} />
                      <Route path="risks" element={<Risks />} />
                      <Route path="risks/:id" element={<RiskDetail />} />
                      <Route path="accidents" element={<Accidents />} />
                      <Route path="accidents/:id" element={<AccidentDetail />} />
                      <Route path="pdca" element={<Pdca />} />
                      <Route path="pdca/:id" element={<PdcaDetail />} />
                      <Route path="nonconforming-outputs" element={<NonconformingOutputs />} />
                      <Route path="nonconforming-outputs/:id" element={<NonconformingOutputDetail />} />
                      <Route path="customer-satisfaction" element={<CustomerSatisfaction />} />
                      <Route path="customer-satisfaction/:id" element={<CustomerSatisfactionDetail />} />
                      <Route path="haccp" element={<Haccp />} />
                      <Route path="haccp/today" element={<HaccpToday />} />
                      <Route path="haccp/:id/:view?/:stepId?" element={<HaccpDetail />} />
                      <Route path="suppliers" element={<Suppliers />} />
                      <Route path="suppliers/:id" element={<SupplierDetail />} />
                      <Route path="management-reviews" element={<ManagementReviews />} />
                      <Route path="management-reviews/:id" element={<ManagementReviewDetail />} />
                      <Route path="settings" element={<Settings />} />
                      <Route path="shares" element={<Shares />} />
                      <Route path="quality-policy" element={<QualityPolicy />} />
                      <Route path="services" element={<Services />} />
                      <Route path="employees" element={<Employees />} />
                      <Route path="my-approvals" element={<MyApprovals />} />
                      <Route path="prise-en-main" element={<GettingStarted />} />
                    </Route>
                    <Route path="*" element={<Navigate to="/" replace />} />
                  </Routes>
                </UsersProvider>
              </MenuVisibilityProvider>
            </TenantProvider>
          </CurrentUserProvider>
        ) : (
          <Routes>
            <Route path="/login" element={<Login />} />
            {/* Pas d'inscription en libre-service : la création de compte reste un geste du
                super admin (voir SuperAdmin.jsx#CreateTenantModal) — cette page statique
                explique la marche à suivre (email pré-rempli), même principe que TeamOff. */}
            <Route path="/register" element={<Register />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/maintenance" element={<Maintenance />} />
            <Route path="/legal/cgu" element={<LegalTerms />} />
            <Route path="/legal/confidentialite" element={<LegalPrivacy />} />
            <Route path="/legal/mentions-legales" element={<LegalNotice />} />
            <Route path="/quiz/:token" element={<PublicQuiz />} />
            <Route path="/" element={<Landing />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        )}
      </Suspense>
    </>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AppRoutes />
    </BrowserRouter>
  );
}
