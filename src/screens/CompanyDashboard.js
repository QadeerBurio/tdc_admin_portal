// src/screens/CompanyDashboard.js
// Employer portal: the shell (PortalNav employer menu on real URLs, design/portal/PortalNav) and the dashboard
// (design/portal/EmpDashboard). The shell loads the same data the old dashboard did and hands it to each screen.
import React, { useState, useContext, useEffect , useRef } from "react";
import { useRouteFade } from "../portal/motion";
import { AuthContext } from "../context/AuthContext";
import { useNavigate, useLocation, Link, Outlet, useOutletContext } from "react-router-dom";
import axios from "axios";
import "../portal/portal.css";
import Ico from "../portal/Ico";
import PortalNav, { EMPLOYER_MENU } from "../portal/PortalNav";
import { PageLoading, StatCard, Pill, Button, EmptyState } from "../portal/kit";
import logoInk from "../portal/assets/tdc-logo-ink.png";
import dotSorted from "./dots/sorted.png";
import AdminJobsManager from "./AdminJobsManager";
import CandidatesManager from "./CandidateManager";
import CandidatePipeline from "./CandidatePipeline";
import CareerInterviews from "./CareerInterviews";
import JobFunnel from "./JobFunnel";
import useFlagsMe from "../portal/useFlagsMe";
import InterviewsManager from "./InterviewsManager";
import ReportsManager from "./ReportsManager";
import "./styles/EmployerPortal.css";
import { API_ORIGIN } from "../config/api";
import { FreeHireCard } from "./FirstHireFree";
import { HiringAccessBanner, useHiringAccess } from "./HiringAccess";
import hiringAccessApi from "../services/hiringAccessApi";
import { CHIP_LABEL, CHIP_TONE } from "../services/trialApi";

// path -> menu item
const NAV_FOR_PATH = {
  "/employee-dashboard": "dashboard",
  "/employee-jobs": "jobs",
  "/candidate": "candidates",
  "/interviews": "interviews",
  "/reports": "reports",
  "/settings": "settings",
  "/first-hire-free": "dashboard",
  "/company-verification": "company",
  "/hiring-results": "results",
};
const LABEL_FOR_NAV = { dashboard: "dashboard", jobs: "jobs", candidates: "candidates", interviews: "interviews", reports: "reports", results: "hiring results", company: "company verification", settings: "settings" };

const CompanyDashboard = () => {
  const { user, token, logout } = useContext(AuthContext);
  const shellFlags = useFlagsMe(); // the Events portal link (eventCreatorV1)
  const navigate = useNavigate();
  const location = useLocation();
  const mainRef = useRef(null);
  useRouteFade(mainRef, location.pathname);
  const [stats, setStats] = useState(null);
  const [recentApplications, setRecentApplications] = useState(null);
  const [upcomingInterviewsList, setUpcomingInterviewsList] = useState(null);
  const dashboardRequest = useRef(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [employeeData, setEmployeeData] = useState(null);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const API_URL = `${API_ORIGIN}/api`;
  const config = { headers: { Authorization: `Bearer ${token}` } };

  useEffect(() => {
    if (token) {
      fetchEmployeeData();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  useEffect(() => {
    if (token && location.pathname === "/employee-dashboard") fetchAllData();
    return () => dashboardRequest.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, location.pathname]);

  // the mobile menu closes when the page changes
  useEffect(() => {
    setIsMobileMenuOpen(false);
  }, [location.pathname]);

  // the menu's company verification chip (not submitted / under review / verified / needs info), refreshed per page
  const [companyChip, setCompanyChip] = useState(null);
  useEffect(() => {
    if (!token) return;
    let live = true;
    const load = () => hiringAccessApi.myCompany().then((d) => { if (live) setCompanyChip(d?.chip || null); }).catch(() => {});
    load();
    // the company verification page says when it sent the details
    window.addEventListener("tdc:company-verification", load);
    return () => { live = false; window.removeEventListener("tdc:company-verification", load); };
  }, [token, location.pathname]);

  // ─── Fetch all data ──────────────────────────────────────────────
  const fetchAllData = async () => {
    dashboardRequest.current?.abort();
    const controller = new AbortController();
    dashboardRequest.current = controller;
    setRefreshing(true);
    const options = { ...config, signal: controller.signal };
    const [summary, applications, interviews] = await Promise.allSettled([
      axios.get(`${API_URL}/jobs/stats`, options),
      axios.get(`${API_URL}/jobs/candidates/all?limit=5`, options),
      axios.get(`${API_URL}/jobs/interviews/upcoming`, options),
    ]);
    if (controller.signal.aborted) return;

    if (summary.status === "fulfilled") {
      const data = summary.value.data;
      setStats({ ...data, shortlistedCandidates: data.shortlistedApplications, hiredCandidates: data.hiredApplications });
    } else {
      setStats(null);
    }
    setRecentApplications(applications.status === "fulfilled" ? applications.value.data : null);
    setUpcomingInterviewsList(interviews.status === "fulfilled" ? interviews.value.data : null);
    setRefreshing(false);
    setLoading(false);
  };

  // ─── Fetch employee data ────────────────────────────────────────
  const fetchEmployeeData = async () => {
    try {
      const res = await axios.get(`${API_URL}/auth/me`, config);
      setEmployeeData({
        ...res.data,
        logo: res.data.logo || "",
        companyName: res.data.companyName || res.data.brandName || "",
        brandName: res.data.brandName || "",
        name: res.data.name || user?.name || "",
      });
    } catch (err) {
      console.error("Error fetching employee data", err);
      setEmployeeData({
        name: user?.name || "",
        email: user?.email || "",
        companyName: user?.companyName || "",
        logo: user?.logo || "",
      });
    }
  };

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

  const getCompanyName = () => {
    return employeeData?.companyName || 
           employeeData?.brandName || 
           user?.companyName || 
           user?.brandName || 
           "Employer";
  };

  const getDisplayName = () => {
    return employeeData?.name || user?.name || "User";
  };

  const getLogoUrl = () => {
    return employeeData?.logo || user?.logo || "";
  };

  const companyName = getCompanyName();
  // the Events portal link: only while eventCreatorV1 is on for this employer
  const employerMenu = EMPLOYER_MENU.map((s) => ({ ...s, items: s.items.filter((i) => i[0] !== "events_portal" || !!shellFlags?.eventCreatorV1) }));
  const displayName = getDisplayName();
  const logoUrl = getLogoUrl();
  const active = NAV_FOR_PATH[location.pathname];

  return (
    <div className={`tdcp tdcp-shell${isMobileMenuOpen ? " nav-open" : ""}`} data-portal="employer">
      <PortalNav
        menu={employerMenu}
        active={active}
        chips={companyChip ? { company: { label: CHIP_LABEL[companyChip], tone: CHIP_TONE[companyChip] } } : {}}
        onSelect={() => setIsMobileMenuOpen(false)}
        userName={companyName}
        userRole="employer"
        portalLabel="employer"
        onLogout={handleLogout}
        onClose={isMobileMenuOpen ? () => setIsMobileMenuOpen(false) : undefined}
        settingsHref="/settings"
      />
      <div className="tdcp-scrim" onClick={() => setIsMobileMenuOpen(false)} aria-hidden="true" />
      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
        <header className="tdcp-topbar">
          <img src={logoInk} alt="tdc." />
          <span style={{ fontWeight: 700, fontSize: 14 }}>{LABEL_FOR_NAV[active] || "employer"}</span>
          <button type="button" className="tdcp-icon-btn" onClick={() => setIsMobileMenuOpen(true)} aria-label="open menu" aria-expanded={isMobileMenuOpen} style={{ width: 44, height: 44, borderRadius: 22, border: "1px solid var(--line)", background: "var(--card)" }}>
            <Ico kind="menu" tone="plain" size={20} />
          </button>
        </header>
        <main className="tdcp-main" ref={mainRef}>
          <Outlet context={{ token, user, stats, recentApplications, upcomingInterviewsList, loading, refreshing, fetchAllData, employeeData, companyName, displayName, logoUrl }} />
        </main>
      </div>
    </div>
  );
};

export default CompanyDashboard;

// ─── the screens inside the shell ───────────────────────────────────
// They take the same props they had as tabs of the old dashboard.
export function EmployerJobs() {
  const { user } = useOutletContext();
  return <AdminJobsManager userRole={user?.role} userName={user?.name} />;
}
// FLAG_CAREER_TIMELINE: pilot employers get the Kanban on the hiring timeline (the classic list stays one
// click away); everyone else gets the classic list as before
export function EmployerCandidates() {
  const { token } = useOutletContext();
  const { search } = useLocation();
  const navigate = useNavigate();
  const params = new URLSearchParams(search);
  const status = params.get("status") || "";
  const applicationId = params.get("application");
  const filteredView = !!(status || applicationId);
  const liveFlags = useFlagsMe(); // refreshed on focus: no reload after a flag change
  const pilot = liveFlags ? !!liveFlags.careerTimeline : null;
  const [classic, setClassic] = useState(false);
  if (pilot === null) return <PageLoading />;
  if (pilot && !classic && !filteredView) return <CandidatePipeline onClassic={() => setClassic(true)} />;
  return (
    <>
      {pilot && <div style={{ padding: "12px 0 0" }}><Button variant="secondary" onClick={() => { setClassic(false); navigate("/candidate"); }}>back to the pipeline</Button></div>}
      <CandidatesManager key={search} token={token} initialStatus={status} applicationId={applicationId} />
    </>
  );
}
// FLAG_CAREER_TIMELINE: pilot employers get their timeline interviews by day (the classic list stays one click
// away); everyone else gets the classic list as before
export function EmployerInterviews() {
  const { token } = useOutletContext();
  const liveFlags = useFlagsMe();
  const pilot = liveFlags ? !!liveFlags.careerTimeline : null;
  const [classic, setClassic] = useState(false);
  if (pilot === null) return <PageLoading />;
  if (pilot && !classic) return <CareerInterviews onClassic={() => setClassic(true)} />;
  return (
    <>
      {pilot && <div style={{ padding: "12px 0 0" }}><Button variant="secondary" onClick={() => setClassic(false)}>back to timeline interviews</Button></div>}
      <InterviewsManager token={token} />
    </>
  );
}
// FLAG_CAREER_TIMELINE: pilot employers also get "hiring by job" (their own jobs' funnel) above the reports
export function EmployerReports() {
  const { token } = useOutletContext();
  const pilot = !!useFlagsMe()?.careerTimeline;
  return <ReportsManager token={token} jobFunnel={pilot ? <JobFunnel /> : null} />;
}

// ─── dashboard (design/portal/EmpDashboard) ─────────────────────────
const STATUS_TONE = { pending: "sand", reviewed: "blue", shortlisted: "yellow", interview: "ink", rejected: "red", hired: "green" };

export function EmployerDashboard() {
  const navigate = useNavigate();
  const { stats, recentApplications, upcomingInterviewsList, loading, refreshing, fetchAllData, companyName } = useOutletContext();
  // free trial / hiring plan: after the trial, "post a job" is locked until tdc grants a plan
  const [access, reloadAccess] = useHiringAccess();
  const locked = !!access.data && !access.data.canPost;
  const partialFailure = !stats || !recentApplications || !upcomingInterviewsList;
  const dateOptions = { timeZone: "Asia/Karachi" };

  if (loading) return <div className="tdcp k-page"><PageLoading label="Loading your dashboard..." /></div>;

  return (
    <div className="tdcp k-page emp-dash" data-screen="employer-dashboard">
      <div className="k-head ew-hero emp-hero">
        <div>
          <p className="emp-hey"><img src={dotSorted} alt="" />{companyName}</p>
          <h1>Hiring overview<span className="dot" aria-hidden="true">.</span></h1>
          <p>Track your open roles, review new applications, and see your next interviews.</p>
        </div>
        <div className="k-actions">
          <Button icon="plus" onClick={() => navigate("/employee-jobs?create=1")} disabled={locked} title={locked ? access.data.lock?.message : undefined} aria-describedby={locked ? "hiring-access-title" : undefined}>post a job</Button>
        </div>
      </div>

      {/* free trial (days left, free hire used or not) or hiring plan (jobs left, valid until); request a plan */}
      <HiringAccessBanner state={access} reload={reloadAccess} />

      {/* First Hire Free (FLAG_EMPLOYER_FIRST_HIRE_FREE): renders nothing outside the pilot */}
      <FreeHireCard />

      {partialFailure && (
        <div className="k-note bad emp-error" role="alert">
          <span>Some dashboard data could not load.</span>
          <Button variant="secondary" size="sm" icon="refresh" loading={refreshing} onClick={fetchAllData}>Retry</Button>
        </div>
      )}

      <section className="emp-dashboard-summary" aria-labelledby="emp-summary-title">
        <div className="emp-summary-heading">
          <h2 id="emp-summary-title">Hiring activity</h2>
          <Link to="/reports" className="k-btn secondary sm">View reports</Link>
        </div>
        {stats ? <div className="k-stats">
          <StatCard label="jobs posted" value={stats.totalJobs} sub={[`${stats.activeJobs} live`, stats.closedJobs ? `${stats.closedJobs} closed` : null, stats.pendingJobs ? `${stats.pendingJobs} waiting for verification` : null].filter(Boolean).join(" · ")} icon="briefcase" tone="coral" onClick={() => navigate("/employee-jobs")} />
          <StatCard label="applications" value={stats.totalApplications} sub={`${stats.pendingApplications} pending`} icon="users" tone="blue" onClick={() => navigate("/candidate")} />
          <StatCard label="shortlisted" value={stats.shortlistedCandidates} sub="ready for interview" icon="star" tone="orange" onClick={() => navigate("/candidate?status=shortlisted")} />
          <StatCard label="hired" value={stats.hiredCandidates} sub="successfully placed" icon="trophy" tone="green" onClick={() => navigate("/reports")} />
        </div> : <div className="k-card emp-section-note">Hiring totals are unavailable.</div>}
      </section>

      <div className="emp-dash-grid">
        <section className="k-card emp-list">
          <div className="emp-list-head">
            <h2><Ico kind="users" tone="blue" size={34} />Recent applications</h2>
            <Link to="/candidate" className="emp-see">View candidates</Link>
          </div>
          {!recentApplications ? <p className="emp-section-note">Recent applications could not load.</p> : recentApplications.length > 0 ? (
            recentApplications.map((app, index) => (
              <Link className="emp-row emp-application-link" to={`/candidate?application=${encodeURIComponent(app._id)}`} key={app._id || index}>
                <span className="emp-i" aria-hidden="true">{(app.fullName?.charAt(0) || "A").toLowerCase()}</span>
                <div className="emp-row-text">
                  <b>{app.fullName || "Unknown"}</b>
                  <span className="k-muted">{[app.jobId?.title || "Position", `${app.yearsOfExperience || 0}y exp`, app.appliedAt ? new Date(app.appliedAt).toLocaleDateString() : "Recently"].join(" · ")}</span>
                </div>
                <Pill tone={STATUS_TONE[app.status || "pending"] || "sand"}>{app.status || "pending"}</Pill>
              </Link>
            ))
          ) : (
            <EmptyState icon="users" tone="blue" title="No recent applications" text="Applications will appear here" />
          )}
        </section>

        <section className="k-card emp-list">
          <div className="emp-list-head">
            <h2><Ico kind="calendar" tone="purple" size={34} />Upcoming interviews</h2>
            <Link to="/interviews" className="emp-see">View schedule</Link>
          </div>
          {!upcomingInterviewsList ? <p className="emp-section-note">Upcoming interviews could not load.</p> : upcomingInterviewsList.length > 0 ? (
            upcomingInterviewsList.map((interview, index) => {
              const d = interview.interviewDate ? new Date(interview.interviewDate) : null;
              return (
                <div className="emp-row" key={interview.interviewId || interview.applicationId || interview._id || index}>
                  <span className="emp-date" aria-hidden="true">
                    <b>{d ? d.toLocaleDateString("en-PK", { ...dateOptions, day: "numeric" }) : "??"}</b>
                    <span>{d ? d.toLocaleDateString("en-PK", { ...dateOptions, month: "short" }) : "TBD"}</span>
                  </span>
                  <div className="emp-row-text">
                    <b>{interview.fullName || "Candidate"}</b>
                    <span className="k-muted">{[interview.jobId?.title || "Position", interview.jobId?.department].filter(Boolean).join(" · ")}</span>
                    <span className="k-muted">{d ? `${d.toLocaleTimeString("en-PK", { ...dateOptions, hour: "2-digit", minute: "2-digit" })} PKT` : "Time TBD"}</span>
                  </div>
                  {interview.meetingLink ? (
                    <a href={interview.meetingLink} target="_blank" rel="noopener noreferrer" className="k-btn secondary sm" aria-label={`join the interview with ${interview.fullName || "the candidate"}`}><Ico kind="play" tone="plain" size={16} />Join</a>
                  ) : interview.location ? (
                    <span className="k-hint emp-interview-location">{interview.location}</span>
                  ) : interview.mode === "phone" ? (
                    <span className="k-hint">phone</span>
                  ) : (
                    <span className="k-hint">No link</span>
                  )}
                </div>
              );
            })
          ) : (
            <div className="emp-none">
              <img src={dotSorted} alt="" />
              <p className="emp-none-t">nothing scheduled<span className="dot" aria-hidden="true">.</span></p>
              <p className="k-muted">shortlist candidates, then schedule from here.</p>
              <Link to="/interviews" className="k-btn secondary">schedule interview</Link>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
