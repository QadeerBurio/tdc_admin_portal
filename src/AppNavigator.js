// src/AppNavigator.jsx
import React, { useContext, lazy } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import { AuthContext } from "./context/AuthContext";
import { PortalShell } from "./PortalFallback";
import { PixelTracker, CookieBanner } from "./web/CookieConsent"; // Meta Pixel: public pages, signed out, after "accept" only

// ── Auth ────────────────────────────────────────────────────────────────
import SignIn from "./screens/SignIn";
import SignupScreen from "./screens/SignUp";
import ForgotPassword from "./screens/ForgotPassword";
import VerifyOTP from "./screens/VerifyOTP";
import ResetPassword from "./screens/ResetPassword";

// ── Public / Landing ────────────────────────────────────────────────────
import Landing from "./screens/Landing";
import InviteRedirect from "./screens/InviteRedirect";
import Ambassador from "./screens/Ambassador";
// P2-5: the public credential check (the QR on certificates and letters), signed in or not
import VerifyCredential from "./screens/VerifyCredential";
import ResumePageRedirect from "./screens/ResumePageRedirect"; // P3d: /r/<link> fallback (normally vercel.json forwards it)
import ConfessionPageRedirect from "./screens/ConfessionPageRedirect"; // P4c: /c/<id> fallback (normally forwarded)
import BrandsProfile from "./screens/roles/BrandsProfile";
import CompanyProfile from "./screens/roles/CompanyProfile";
import EventsProfile from "./screens/roles/EventsProfile";
import OfferImagesGallery from "./screens/OfferImagesGallery";
import AppStoreReviews from "./screens/roles/AppStoreReviews";
import UniversitiesSection from "./screens/roles/UniversitiesSection";
import PrivacyPolicy from "./screens/roles/PrivacyPolicy";
import ChildSafetyStandards from "./screens/roles/ChildSafetyStandards";
import DeleteAccount from "./screens/roles/DeleteAccount"; // feat/delete-account: Google Play's account / data deletion link
import Founder from "./screens/roles/Founder";
import Suspended from "./screens/Suspended"; // feat/account-suspension
import { useSuspension } from "./portal/suspension";

// ── Portal screens: loaded on demand, so the public pages ship without portal code ──
// Their CSS stays in the main stylesheet, in the same order as before (it includes the global reset).
import "./screens/styles/AdminDashboard.css";
import "./screens/styles/EventManagement.css";
import "./screens/styles/Brands.css";

// ── Brand / Student ─────────────────────────────────────────────────────
const Home = lazy(() => import("./screens/Home"));
const ClaimedUsers = lazy(() => import("./screens/ClaimedUsers"));
const VerifyClaim = lazy(() => import("./screens/VerifyClaim"));
const SavingsHistory = lazy(() => import("./screens/SavingsHistory"));
const BrandRevenue = lazy(() => import("./screens/BrandRevenue")); // feat/brand-revenue
const CreateOffer = lazy(() => import("./screens/CreateOffer"));
const BrandVerifyScreen = lazy(() => import("./screens/BrandVerifyScreen"));
const Branches = lazy(() => import("./screens/Branches"));
const BrandLoyalty = lazy(() => import("./screens/BrandLoyalty"));
const BrandSurpriseBoxes = lazy(() => import("./screens/BrandSurpriseBoxes")); // FLAG_SURPLUS_BOXES

// ── Admin ───────────────────────────────────────────────────────────────
const AdminDashboard = lazy(() => import("./screens/AdminDashboard"));
const CreateOfferAdmin = lazy(() => import("./screens/CreateOfferAdmin"));
const ProgramApplication = lazy(() => import("./screens/ProgramApplication"));
const StudentDossier = lazy(() => import("./screens/StudentDossier"));
const AdminPackageScreen = lazy(() => import("./screens/Traveling"));
const CardManager = lazy(() => import("./screens/CardManager"));
const AdminPackage = lazy(() => import("./screens/AdminPackage"));
const TravelDashboard = lazy(() => import("./screens/TravelDashboard"));
const TravelerHome = lazy(() => import("./screens/TravelDashboard").then((m) => ({ default: m.TravelerHome })));
const TravelPackages = lazy(() => import("./screens/travel/TravelPackages"));
const PartnerBookings = lazy(() => import("./screens/travel/PartnerBookings"));
const RedeemOffer = lazy(() => import("./screens/travel/RedeemOffer"));
const TripHistory = lazy(() => import("./screens/travel/TripHistory"));
const StudentSavings = lazy(() => import("./screens/travel/StudentSavings"));
const TravelSettings = lazy(() => import("./screens/travel/TravelSettings"));
const CompanyDashboard = lazy(() => import("./screens/CompanyDashboard"));
const employerScreen = (name) => lazy(() => import("./screens/CompanyDashboard").then((m) => ({ default: m[name] })));
const FirstHireFreePage = lazy(() => import("./screens/FirstHireFree")); // FLAG_EMPLOYER_FIRST_HIRE_FREE
const CompanyVerificationPage = lazy(() => import("./screens/CompanyVerification")); // every employer: jobs go live once verified
const analyticsScreen = (name) => lazy(() => import("./screens/BusinessAnalytics").then((m) => ({ default: m[name] })));
const BrandInsights = analyticsScreen("BrandInsights");
const HiringResults = analyticsScreen("HiringResults");
const EmployerDashboard = employerScreen("EmployerDashboard");
const EmployerJobs = employerScreen("EmployerJobs");
const EmployerCandidates = employerScreen("EmployerCandidates");
const EmployerInterviews = employerScreen("EmployerInterviews");
const EmployerReports = employerScreen("EmployerReports");
const EmployerCandidateProfile = lazy(() => import("./screens/CandidateProfile")); // FLAG_CAREER_TIMELINE
const EmployerSettings = lazy(() => import("./screens/EmployerSettings"));
const EventManagement = lazy(() => import("./screens/EventManagement"));
const BrandApprovalScreen = lazy(() => import("./screens/BrandApprovalScreen"));

// ── 🆕 Crew (Admin) ─────────────────────────────────────────────────────

// ── 🆕 Engagement (Admin) ───────────────────────────────────────────────
const DropsSchedule = lazy(() => import("./screens/DropsSchedule"));
const AcceptInvite = lazy(() => import("./screens/AcceptInvite"));
const EngagementMetrics = lazy(() => import("./screens/EngagementMetrics"));
const RewardsAdmin = lazy(() => import("./screens/RewardsAdmin"));
const TestPush = lazy(() => import("./screens/TestPush"));

// ── 🆕 Brand Campaigns ──────────────────────────────────────────────────
const BrandCampaigns = lazy(() => import("./screens/BrandCampaigns"));
const VerifyReward = lazy(() => import("./screens/VerifyReward"));
const MyOffers = lazy(() => import("./screens/MyOffers"));
const BrandSettings = lazy(() => import("./screens/BrandSettings"));
const StoreConnect = lazy(() => import("./screens/StoreConnect")); // feat/store-connect (flag storeConnectV1)
const BrandPromote = lazy(() => import("./screens/BrandPromote")); // "promote my offer" (flag brandPromoteV1)
const BrandDashboard = lazy(() => import("./screens/Home").then((m) => ({ default: m.BrandDashboard })));
// Event Creator portal (flag eventCreatorV1): Events accounts, and brands / employers with an Events workspace
const EventCreator = lazy(() => import("./screens/eventCreator/EventCreator"));
const PublicInvite = lazy(() => import("./screens/eventCreator/EventCreator").then((m) => ({ default: m.PublicInvite })));

export default function AppNavigator() {
  const { user } = useContext(AuthContext);
  const suspension = useSuspension();

  // ────────────────────────────────────────────────────────────────────────
  // NOT LOGGED IN
  // ────────────────────────────────────────────────────────────────────────
  if (!user) {
    return (
      <>
      <PixelTracker />
      <CookieBanner />
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/login" element={<SignIn />} />
        <Route path="/signup" element={<SignupScreen />} />
        <Route path="/ambassador" element={<Ambassador />} />
        {/* P1-2: invite links; normally the host serves public/i/index.html itself (vercel.json) */}
        <Route path="/i/:code" element={<InviteRedirect />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/verify-otp" element={<VerifyOTP />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/brands" element={<BrandsProfile />} />
        <Route path="/company_profile" element={<CompanyProfile />} />
        <Route path="/for-events" element={<EventsProfile />} />
        <Route path="/OfferImagesGallery" element={<OfferImagesGallery />} />
        <Route path="/AppStoreReviews" element={<AppStoreReviews />} />
        <Route path="/universities" element={<UniversitiesSection />} />
        <Route path="/privacy" element={<PrivacyPolicy />} />
        <Route path="/child-safety" element={<ChildSafetyStandards />} />
        <Route path="/delete-account" element={<DeleteAccount />} />
        <Route path="/founder" element={<Founder />} />
        {/* Phase A: an admin invitation e-mail's link */}
        <Route path="/admin/accept-invite" element={<AcceptInvite />} />
        {/* Phase 3a: an Event Creator team invitation (log in or sign up from it) */}
        <Route path="/event-creator/invite/*" element={<PortalShell><PublicInvite /></PortalShell>} />
        <Route path="/verify/:id" element={<VerifyCredential />} />
        <Route path="/r/:slug" element={<ResumePageRedirect />} />
        <Route path="/c/:id" element={<ConfessionPageRedirect />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      </>
    );
  }

  // ────────────────────────────────────────────────────────────────────────
  // SUSPENDED (feat/account-suspension): brand / employer / organizer accounts see only the suspended screen, the
  // privacy policy and account deletion. Admin accounts are never suspended.
  // ────────────────────────────────────────────────────────────────────────
  if (suspension && user.role !== "admin") {
    return (
      <Routes>
        <Route path="/privacy" element={<PrivacyPolicy />} />
        <Route path="/delete-account" element={<DeleteAccount />} />
        <Route path="/child-safety" element={<ChildSafetyStandards />} />
        <Route path="*" element={<Suspended />} />
      </Routes>
    );
  }

  // ────────────────────────────────────────────────────────────────────────
  // ADMIN
  // ────────────────────────────────────────────────────────────────────────
  if (user.role === "admin") {
    return (
      <PortalShell>
      <Routes>
        <Route path="/admin" element={<AdminDashboard />} />
        <Route path="/admin/users/:role/:id" element={<AdminDashboard />} />
        <Route path="/createofferadmin" element={<CreateOfferAdmin />} />
        {/* old admin URLs: the page inside the admin portal (its menu and sign-in check) */}
        <Route path="/adminoffers" element={<Navigate to="/admin" replace state={{ page: "offers", tab: "all" }} />} />
        <Route path="/adminjobsmanager" element={<Navigate to="/admin" replace state={{ page: "manage_jobs" }} />} />
        <Route path="/adminexchangemanage" element={<Navigate to="/admin" replace state={{ page: "exchange_program" }} />} />
        <Route path="/program" element={<ProgramApplication />} />
        <Route path="/dossier" element={<StudentDossier />} />
        <Route path="/package" element={<AdminPackageScreen />} />
        <Route path="/cardmanager" element={<CardManager />} />
        <Route path="/booking" element={<AdminPackage />} />
        <Route path="/BrandApprovalScreen" element={<BrandApprovalScreen />} />
        <Route path="/admin/brands-revenue" element={<Navigate to="/admin" replace state={{ page: "all_brands_revenue" }} />} />
        <Route path="/eventmanagement" element={<EventManagement />} />

        {/* 🆕 Crew — standalone routes */}
        {/* the crew pages live in the admin portal (menu "crew"): the old URLs open them there */}
        <Route path="/crew/inbox" element={<Navigate to="/admin" replace state={{ page: "crew_inbox" }} />} />
        <Route path="/crew/partners" element={<Navigate to="/admin" replace state={{ page: "crew_partners" }} />} />
        <Route path="/crew/campaigns" element={<Navigate to="/admin" replace state={{ page: "crew_campaigns" }} />} />
        <Route path="/crew/credentials" element={<Navigate to="/admin" replace state={{ page: "crew_credentials" }} />} />

        {/* 🆕 Engagement — standalone routes */}
        <Route path="/engagement/drops" element={<DropsSchedule />} />
        <Route path="/engagement/metrics" element={<EngagementMetrics />} />
        <Route path="/engagement/rewards" element={<RewardsAdmin />} />
        <Route path="/engagement/test-push" element={<TestPush />} />

        {/* 🆕 Brand Campaigns — read-only admin view */}
        <Route path="/brand-campaigns" element={<BrandCampaigns />} />

        <Route path="/" element={<Navigate to="/admin" replace />} />
        <Route path="/privacy" element={<PrivacyPolicy />} />
        <Route path="/child-safety" element={<ChildSafetyStandards />} />
        <Route path="/delete-account" element={<DeleteAccount />} />
        <Route path="/founder" element={<Founder />} />
        <Route path="/verify/:id" element={<VerifyCredential />} />
        <Route path="/r/:slug" element={<ResumePageRedirect />} />
        <Route path="/c/:id" element={<ConfessionPageRedirect />} />
        <Route path="*" element={<Navigate to="/admin" replace />} />
      </Routes>
      </PortalShell>
    );
  }

  // ────────────────────────────────────────────────────────────────────────
  // TRAVELER
  // ────────────────────────────────────────────────────────────────────────
  if (user.role === "traveler") {
    return (
      <PortalShell>
      <Routes>
        {/* travel partner portal: the TravelDashboard shell (sidebar) around every travel screen, each on its own path */}
        <Route element={<TravelDashboard />}>
          <Route path="/traveler-dashboard" element={<TravelerHome />} />
          <Route path="/traveler/packages" element={<TravelPackages />} />
          <Route path="/traveler/bookings" element={<PartnerBookings />} />
          <Route path="/traveler/redeem" element={<RedeemOffer />} />
          <Route path="/traveler/history" element={<TripHistory />} />
          <Route path="/traveler/savings" element={<StudentSavings />} />
          <Route path="/settings" element={<TravelSettings />} />
        </Route>
        <Route path="/" element={<Navigate to="/traveler-dashboard" replace />} />
        <Route path="/privacy" element={<PrivacyPolicy />} />
        <Route path="/child-safety" element={<ChildSafetyStandards />} />
        <Route path="/delete-account" element={<DeleteAccount />} />
        <Route path="/founder" element={<Founder />} />
        <Route path="/verify/:id" element={<VerifyCredential />} />
        <Route path="/r/:slug" element={<ResumePageRedirect />} />
        <Route path="/c/:id" element={<ConfessionPageRedirect />} />
        <Route path="*" element={<Navigate to="/traveler-dashboard" replace />} />
      </Routes>
      </PortalShell>
    );
  }

  // ────────────────────────────────────────────────────────────────────────
  // EMPLOYEE
  // ────────────────────────────────────────────────────────────────────────
  if (user.role === "employee") {
    return (
      <PortalShell>
      <Routes>
        {/* employer portal: the CompanyDashboard shell (sidebar) around every employer screen, each on its own path */}
        <Route element={<CompanyDashboard />}>
          <Route path="/employee-dashboard" element={<EmployerDashboard />} />
          <Route path="/employee-jobs" element={<EmployerJobs />} />
          <Route path="/candidate" element={<EmployerCandidates />} />
          <Route path="/candidate/:applicationId" element={<EmployerCandidateProfile />} />
          <Route path="/interviews" element={<EmployerInterviews />} />
          <Route path="/reports" element={<EmployerReports />} />
          <Route path="/settings" element={<EmployerSettings />} />
          <Route path="/first-hire-free" element={<FirstHireFreePage />} />
          <Route path="/company-verification" element={<CompanyVerificationPage />} />
          <Route path="/hiring-results" element={<HiringResults />} />
        </Route>
        <Route path="/event-creator/*" element={<EventCreator />} />
        <Route path="/" element={<Navigate to="/employee-dashboard" replace />} />
        <Route path="/privacy" element={<PrivacyPolicy />} />
        <Route path="/child-safety" element={<ChildSafetyStandards />} />
        <Route path="/delete-account" element={<DeleteAccount />} />
        <Route path="/founder" element={<Founder />} />
        <Route path="/verify/:id" element={<VerifyCredential />} />
        <Route path="/r/:slug" element={<ResumePageRedirect />} />
        <Route path="/c/:id" element={<ConfessionPageRedirect />} />
        <Route path="*" element={<Navigate to="/employee-dashboard" replace />} />
      </Routes>
      </PortalShell>
    );
  }

  // ────────────────────────────────────────────────────────────────────────
  // EVENTS (an Events account: the Event Creator portal only)
  // ────────────────────────────────────────────────────────────────────────
  if (user.role === "organizer") {
    return (
      <PortalShell>
      <Routes>
        <Route path="/event-creator/*" element={<EventCreator />} />
        <Route path="/privacy" element={<PrivacyPolicy />} />
        <Route path="/child-safety" element={<ChildSafetyStandards />} />
        <Route path="/delete-account" element={<DeleteAccount />} />
        <Route path="/founder" element={<Founder />} />
        <Route path="/verify/:id" element={<VerifyCredential />} />
        <Route path="*" element={<Navigate to="/event-creator" replace />} />
      </Routes>
      </PortalShell>
    );
  }

  // ────────────────────────────────────────────────────────────────────────
  // BRAND / STUDENT (default)
  // ────────────────────────────────────────────────────────────────────────
  return (
    <PortalShell>
    <Routes>
      {/* brand portal: the Home shell (sidebar) around every brand screen, each on its own path */}
      <Route element={<Home />}>
        <Route path="/home" element={<BrandDashboard />} />
        <Route path="/discount" element={<MyOffers />} />
        <Route path="/create-offer" element={<CreateOffer />} />
        <Route path="/claimedUsers" element={<ClaimedUsers />} />
        <Route path="/verifyclaim" element={<VerifyClaim />} />
        {/* redemptions and revenue are tabs of insights (InsightsTabs.js); the old paths still open them */}
        <Route path="/savinghistory" element={<Navigate to="/insights/redemptions" replace />} />
        <Route path="/revenue" element={<Navigate to="/insights/revenue" replace />} />
        <Route path="/insights/redemptions" element={<SavingsHistory />} />
        <Route path="/insights/revenue" element={<BrandRevenue />} />
        <Route path="/BrandVerifyScreen" element={<BrandVerifyScreen />} />
        <Route path="/Branches" element={<Branches />} />
        <Route path="/loyalty" element={<BrandLoyalty />} />
        <Route path="/surprise-boxes" element={<BrandSurpriseBoxes />} />
        <Route path="/insights" element={<BrandInsights />} />
        <Route path="/brand-campaigns" element={<BrandCampaigns />} />
        <Route path="/verifyrward" element={<VerifyReward />} />
        <Route path="/settings" element={<BrandSettings />} />
        <Route path="/store-connect" element={<StoreConnect />} />
        <Route path="/promote" element={<BrandPromote />} />
      </Route>
      <Route path="/event-creator/*" element={<EventCreator />} />

      <Route path="/" element={<Navigate to="/home" replace />} />
      <Route path="/privacy" element={<PrivacyPolicy />} />
      <Route path="/child-safety" element={<ChildSafetyStandards />} />
      <Route path="/delete-account" element={<DeleteAccount />} />
      <Route path="/founder" element={<Founder />} />
      <Route path="/verify/:id" element={<VerifyCredential />} />
      <Route path="/r/:slug" element={<ResumePageRedirect />} />
      <Route path="/c/:id" element={<ConfessionPageRedirect />} />
      <Route path="*" element={<Navigate to="/home" replace />} />
    </Routes>
    </PortalShell>
  );
}
