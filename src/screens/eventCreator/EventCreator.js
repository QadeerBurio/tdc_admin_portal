// eventCreator/EventCreator.js — the Event Creator portal at /event-creator (Phase 1, flag eventCreatorV1), in the same
// shell as the brand and employer portals (PortalNav + topbar). Who sees what:
//   an active workspace          the portal (dashboard, my events, create, registrations, review inbox, settings)
//   a pending application        the application status (and the document upload if it's still missing)
//   rejected / suspended         the reason; a rejected organizer can apply again
//   no membership                "Apply for Events access" (a brand or employer: the same account, one e-mail)
//   flag off for this account    "not open yet" (the server answers 404)
// A brand or employer with an approved workspace switches between workspaces in the topbar and goes back to its own
// portal from the menu.
// Phase 3a (flag eventTeamV1): the switcher also lists workspaces this account joined as a manager or check-in staff.
// The menu follows the role: check-in staff see only check-in; a manager has no settings or team; the owner has
// everything plus the team page. /event-creator/invite/:token is the invitation link (also signed out: AppNavigator).
// Phase 3b (flag eventPaidV1 for the workspace's owner: membership.paid): "payments" for the owner and managers, never
// for check-in staff.
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { Routes, Route, Navigate, useLocation, useNavigate } from "react-router-dom";
import { AuthContext } from "../../context/AuthContext";
import PortalNav, { EVENTS_MENU } from "../../portal/PortalNav";
import Ico from "../../portal/Ico";
import { Button, Card, PageHeader, PageLoading, Pill, EmptyState, Facts, toast } from "../../portal/kit";
import logoInk from "../../portal/assets/tdc-logo-ink.png";
import OrganizerFields, { EMPTY_ORGANIZER, organizerErrors, organizerBody } from "./OrganizerFields";
import * as ec from "./ecApi";
import { Dashboard, MyEvents, Registrations, ReviewInbox, Settings } from "./ecScreens";
import EventEditor from "./EventEditor";
import CheckIn from "./CheckIn";
import { Team, InvitePage } from "./Team";
import Payments from "./Payments";

const KEY = "tdc.eventCreator.workspace";
const HOME_FOR_ROLE = { brand: ["/home", "brand portal"], employee: ["/employee-dashboard", "employer portal"] };
const navFor = (path) => {
  if (path.startsWith("/event-creator/events/new")) return "create";
  if (path.startsWith("/event-creator/events")) return "events";
  if (path.startsWith("/event-creator/registrations")) return "registrations";
  if (path.startsWith("/event-creator/inbox")) return "inbox";
  if (path.startsWith("/event-creator/settings")) return "settings";
  if (path.startsWith("/event-creator/check-in")) return "checkin";
  if (path.startsWith("/event-creator/team")) return "team";
  if (path.startsWith("/event-creator/payments")) return "payments";
  return "dashboard";
};
const LABELS = { dashboard: "dashboard", events: "my events", create: "create event", registrations: "registrations", inbox: "review inbox", settings: "settings", checkin: "check-in", team: "team", payments: "payments" };
const CHECKIN_ITEM = ["checkin", "check-in", "qr", "green", "/event-creator/check-in"];
const TEAM_ITEM = ["team", "team", "users", "sky", "/event-creator/team"];
const PAYMENTS_ITEM = ["payments", "payments", "wallet", "green", "/event-creator/payments"];
/** the menu items for a role (Phase 3a); without the team flag: Phase 1's menu. paid (Phase 3b): + payments */
export function menuFor(role, team, paid = false) {
  const base = paid ? [...EVENTS_MENU[0].items, PAYMENTS_ITEM] : EVENTS_MENU[0].items;
  if (!team) return base;
  if (role === "checkin") return [CHECKIN_ITEM];
  if (role === "manager") return [...base, CHECKIN_ITEM];
  return [...base, CHECKIN_ITEM, TEAM_ITEM];
}
const inviteToken = (path) => (/^\/event-creator\/invite\/([^/?#]+)/.exec(path) || [])[1] || "";

// signed out: the invitation link's page in the plain events frame (AppNavigator)
export function PublicInvite() {
  return <Frame><Routes><Route path=":token" element={<InvitePage />} /></Routes></Frame>;
}

export default function EventCreator() {
  const { user, logout } = useContext(AuthContext);
  const navigate = useNavigate();
  const location = useLocation();
  const [state, setState] = useState({ loading: true });
  const [menuOpen, setMenuOpen] = useState(false);
  const [wid, setWid] = useState(() => { try { return localStorage.getItem(KEY) || ""; } catch { return ""; } });

  const load = useCallback(async () => {
    try {
      const r = await ec.me();
      setState({ loading: false, memberships: r?.memberships || [], canApply: !!r?.canApply, team: !!r?.team });
    } catch (e) {
      setState({ loading: false, closed: e?.response?.status === 404, error: e?.response?.status === 404 ? null : ec.errorText(e) });
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const active = useMemo(() => (state.memberships || []).filter((m) => m.workspace.status === "active").map((m) => ({ ...m.workspace, role: m.role || "owner", draftIds: m.draftIds || [], paid: !!m.paid })), [state.memberships]);
  const current = active.find((w) => w.id === wid) || active[0] || null;
  useEffect(() => { if (current) { try { localStorage.setItem(KEY, current.id); } catch { /* private mode */ } } }, [current]);

  // an invitation link opened before logging in: back to it once signed in
  const invitePath = inviteToken(location.pathname);
  useEffect(() => {
    if (invitePath) return;
    let pending = "";
    try { pending = localStorage.getItem(ec.PENDING_INVITE_KEY) || ""; } catch { /* private mode */ }
    if (pending) navigate(`/event-creator/invite/${pending}`, { replace: true });
  }, [invitePath, navigate]);

  const back = HOME_FOR_ROLE[user?.role];
  const handleLogout = () => { logout(); navigate("/login?portal=events", { replace: true }); };

  if (invitePath) return <Frame back={back} onLogout={handleLogout}><Routes><Route path="invite/:token" element={<InvitePage onJoined={load} />} /></Routes></Frame>;
  if (state.loading) return <Frame><PageLoading label="opening the events portal…" /></Frame>;
  if (state.closed) return <Frame><Closed back={back} /></Frame>;
  if (state.error) return <Frame><EmptyState icon="alert" tone="red" title="couldn't open the events portal" text={state.error} action={<Button onClick={load}>try again</Button>} /></Frame>;
  if (!current) return <Frame back={back} onLogout={handleLogout}><Status memberships={state.memberships} canApply={state.canApply} onDone={load} /></Frame>;

  const nav = navFor(location.pathname);
  const role = state.team ? current.role : "owner";
  const paid = current.paid && role !== "checkin";
  const items = menuFor(role, state.team, paid);
  const menu = [{ ...EVENTS_MENU[0], items: back ? [...items, ["back", back[1], "home", "sand", back[0]]] : items }];
  const owner = role === "owner";
  return (
    <div className={`tdcp tdcp-shell${menuOpen ? " nav-open" : ""}`} data-portal="events">
      <PortalNav
        menu={menu}
        active={nav}
        onSelect={() => setMenuOpen(false)}
        userName={current.name}
        userRole={owner ? "event organizer" : ec.ROLE_LABEL[role]}
        portalLabel="events portal"
        onLogout={handleLogout}
        onClose={menuOpen ? () => setMenuOpen(false) : undefined}
        settingsHref={owner ? "/event-creator/settings" : undefined}
      />
      <div className="tdcp-scrim" onClick={() => setMenuOpen(false)} aria-hidden="true" />
      <div style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column" }}>
        <header className="tdcp-topbar">
          <img src={logoInk} alt="tdc." />
          <span style={{ fontWeight: 700, fontSize: 14 }}>{LABELS[nav]}</span>
          <button type="button" className="tdcp-icon-btn" onClick={() => setMenuOpen(true)} aria-label="open menu" aria-expanded={menuOpen} style={{ width: 44, height: 44, borderRadius: 22, border: "1px solid var(--line)", background: "var(--card)" }}>
            <Ico kind="menu" tone="plain" size={20} />
          </button>
        </header>
        <main className="tdcp-main">
          {active.length > 1 && (
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
              {active.length > 1 && (
                <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14 }}>
                  <span>workspace</span>
                  <select className="k-select" value={current.id} onChange={(e) => { setWid(e.target.value); navigate("/event-creator"); }} aria-label="switch workspace">
                    {active.map((w) => <option key={w.id} value={w.id}>{w.name}{state.team && w.role !== "owner" ? ` (${ec.ROLE_LABEL[w.role]})` : ""}</option>)}
                  </select>
                </label>
              )}
            </div>
          )}
          {role === "checkin" ? (
            <Routes key={current.id}>
              <Route path="check-in" element={<CheckIn wid={current.id} />} />
              <Route path="*" element={<Navigate to="/event-creator/check-in" replace />} />
            </Routes>
          ) : (
            <Routes key={current.id}>
              <Route index element={<Dashboard wid={current.id} />} />
              <Route path="events" element={<MyEvents wid={current.id} />} />
              <Route path="events/new" element={<EventEditor wid={current.id} owner={owner} workspaceName={current.name} key="new" />} />
              <Route path="events/:id" element={<EventEditor wid={current.id} owner={owner} workspaceName={current.name} />} />
              <Route path="registrations" element={<Registrations wid={current.id} canExport={state.team} />} />
              <Route path="inbox" element={<ReviewInbox wid={current.id} />} />
              {owner && <Route path="settings" element={<Settings wid={current.id} onSaved={load} team={state.team} />} />}
              {state.team && <Route path="check-in" element={<CheckIn wid={current.id} />} />}
              {state.team && owner && <Route path="team" element={<Team wid={current.id} />} />}
              {paid && <Route path="payments" element={<Payments wid={current.id} />} />}
              <Route path="*" element={<Navigate to="/event-creator" replace />} />
            </Routes>
          )}
        </main>
      </div>
    </div>
  );
}

// the page around the status / apply screens (no workspace yet)
function Frame({ children, back, onLogout }) {
  return (
    <div className="tdcp" data-portal="events" style={{ minHeight: "100vh" }}>
      <header className="tdcp-topbar" style={{ display: "flex" }}>
        <img src={logoInk} alt="tdc." />
        <span style={{ fontWeight: 700, fontSize: 14 }}>events portal</span>
        <span style={{ display: "flex", gap: 8 }}>
          {back && <a className="tdcp-btn tdcp-btn-secondary" href={back[0]}>{back[1]}</a>}
          {onLogout && <button type="button" className="tdcp-btn tdcp-btn-secondary" onClick={onLogout}>log out</button>}
        </span>
      </header>
      <main className="tdcp-main" style={{ maxWidth: 760, margin: "0 auto" }}>{children}</main>
    </div>
  );
}

function Closed({ back }) {
  return (
    <EmptyState icon="calendar" tone="purple" title="the events portal isn't open for your account yet"
      text="tdc is opening event creation to organizers step by step."
      action={back ? <a className="tdcp-btn tdcp-btn-primary" href={back[0]}>back to your {back[1]}</a> : null} />
  );
}

const STATUS_TEXT = {
  pending: ["in review", "blue", "tdc is reviewing your application. you'll be able to create events once it's approved."],
  rejected: ["not approved", "red", "your application wasn't approved."],
  suspended: ["paused", "orange", "this organizer workspace is paused."],
};
function Status({ memberships, canApply, onDone }) {
  const [applying, setApplying] = useState(false);
  const list = memberships || [];
  if (!list.length || applying) return <ApplyForEvents onDone={() => { setApplying(false); onDone(); }} />;
  return (
    <>
      <PageHeader title="your events application" sub="one account, one e-mail: your events workspace sits next to your other tdc portals." />
      {list.map(({ workspace: w }) => {
        const [label, tone, text] = STATUS_TEXT[w.status] || ["", "sand", ""];
        return (
          <Card key={w.id} title={w.name} icon="calendar" tone="purple" action={<Pill tone={tone}>{label}</Pill>}>
            <p style={{ marginTop: 0 }}>{text}</p>
            {w.reason && <p><b>reason:</b> {w.reason}</p>}
            <Facts rows={[["type", (ec.WORKSPACE_TYPES.find(([id]) => id === w.type) || [])[1]], ["university", w.universityName], ["city", w.city], ["verification", w.verification?.method === "document" ? `document (${w.verification.documents} uploaded)` : `university e-mail ${w.verification?.universityEmail || ""}`], ["applied", w.createdAt ? new Date(w.createdAt).toLocaleDateString() : ""]]} />
            {w.status === "pending" && w.verification?.method === "document" && <DocumentUpload wid={w.id} onDone={onDone} />}
          </Card>
        );
      })}
      {canApply && list.every((m) => m.workspace.status !== "pending") && <Button style={{ marginTop: 12 }} onClick={() => setApplying(true)}>apply for events access</Button>}
    </>
  );
}

function DocumentUpload({ wid, onDone }) {
  const [file, setFile] = useState(null);
  const [kind, setKind] = useState("society_letter");
  const [busy, setBusy] = useState(false);
  const ref = useRef(null);
  const send = async () => {
    if (!file) return;
    setBusy(true);
    try { await ec.uploadDocument(wid, file, kind); toast("document uploaded"); setFile(null); if (ref.current) ref.current.value = ""; onDone(); } catch (e) { toast(ec.errorText(e), "error"); } finally { setBusy(false); }
  };
  return (
    <div style={{ marginTop: 12, display: "grid", gap: 8 }}>
      <label htmlFor={`doc-${wid}`} style={{ fontWeight: 600 }}>add a letter or ID card (PDF, JPEG, PNG or WebP, up to 5 MB)</label>
      <select className="k-select" aria-label="what the document is" value={kind} onChange={(e) => setKind(e.target.value)}>
        <option value="society_letter">society letter</option>
        <option value="university_id_card">university ID card</option>
        <option value="company_letter">company letter</option>
        <option value="other">other</option>
      </select>
      <input id={`doc-${wid}`} ref={ref} type="file" accept="application/pdf,image/jpeg,image/png,image/webp" onChange={(e) => setFile(e.target.files?.[0] || null)} />
      <Button onClick={send} loading={busy} disabled={!file}>upload</Button>
    </div>
  );
}

// "Apply for Events access": an existing brand / employer (or an organizer applying again)
export function ApplyForEvents({ onDone }) {
  const [v, setV] = useState(EMPTY_ORGANIZER);
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const errs = organizerErrors(v);
  const send = async (e) => {
    e.preventDefault();
    setTouched(true);
    if (Object.keys(errs).length) return;
    setBusy(true); setError("");
    try {
      const r = await ec.requestAccess(organizerBody(v));
      if (v.verificationMethod === "document" && v.file && r?.workspace?.id) {
        try { await ec.uploadDocument(r.workspace.id, v.file, v.documentKind); } catch { /* shown again on the status screen */ }
      }
      toast("application sent");
      onDone();
    } catch (err) { setError(ec.errorText(err)); } finally { setBusy(false); }
  };
  return (
    <form onSubmit={send} noValidate className="tdcw" style={{ background: "transparent" }}>
      <PageHeader title="apply for events access" sub="organize free events for students. tdc reviews every organizer and every event." />
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      <div className="form-col" style={{ maxWidth: 520 }}>
        <OrganizerFields value={v} onChange={setV} errors={touched ? errs : {}} />
        <Button type="submit" loading={busy}>send application</Button>
      </div>
    </form>
  );
}
