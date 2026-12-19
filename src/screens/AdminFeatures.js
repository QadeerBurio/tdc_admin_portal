// AdminFeatures.js: admin "features" page (oversight menu). One tab per feature that can be set per account:
// - "default for all students / brands / employers": one switch per role the feature has a default for, ON unless an
//   admin turned it off; a change asks for a reason and a confirm ("turn off for every brand"); server:
//   PUT /api/admin/features/defaults/:flag { role }. Shown with who set it, when and why.
// - every account forced on or forced off (server: GET /api/admin/features/flag/:flag), newest first, with who and
//   why, and "reset to default" (asks for a reason; the admin log keeps it).
// The Railway state is shown as counts only.
// feat/features-page (owner, 17 Dec 2026): easier to read. A search box, a filter (all / on / off / by role) and every
// feature as a row, grouped by area (src/portal/featureInfo.js), with what it does in plain words and where it is on
// ("on for students and brands", "on for students via launch", "off"); a row opens the same detail card and list.
// Organizers have their own default (Event Creator).
// Push switches (server: defaults[role].push, 15 Dec 2026): pushTargeting (admins: on; students), pushReachV1 and the
// four place pushes (students), newOfferPushV2 and brandPromoteV1 (brands); all on by default. Turned off: "Railway
// decides", exactly as before the switch existed (never a forced off for the whole role).
import React, { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import featuresApi from "../services/featuresApi";
import { PageHeader, PageLoading, Table, Button, Pill, EmptyState, Card, SearchInput, Segmented, toast } from "../portal/kit";
import { AREAS, infoOf } from "../portal/featureInfo";
import UniversityRules from "../portal/UniversityRules"; // feat/university-rules
import FeatureReasonDialog from "../portal/FeatureReasonDialog";
import { Switch } from "../portal/AccountFeatures";
import HiddenTemplates from "../portal/HiddenTemplates"; // owner (25 Nov 2026): hide a resume template, no app update
import AppVersionCard from "../portal/AppVersionCard"; // feat/app-version-admin: the app's update screen / banner
import MetaSheetAbCard from "../portal/MetaSheetAbCard"; // Meta consent sheet A/B test: the two yes rates

const ONE = { student: "student", brand: "brand", employee: "employer", organizer: "organizer", admin: "admin" };
const MANY = { student: "students", brand: "brands", employee: "employers", organizer: "organizers", admin: "admins" };
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

const PAGE = 50;
const ROLE_LABEL = { student: "student", brand: "brand", employee: "employer", organizer: "organizer", admin: "admin" };
const ROLE_ORDER = ["student", "brand", "employee", "organizer", "admin"];
const joinList = (xs) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const defaultsOf = (f) => f?.defaults || (f?.studentDefault ? { student: { ...f.studentDefault, set: !!f.studentDefault.setAt } } : {});
// where a feature is on, in plain words: { on: "all" | "some" | "none", text, tone }
export function statusOf(f) {
  if (f.killed) return { on: "none", text: "off for everyone (Railway kill switch)", tone: "red" };
  const d = defaultsOf(f);
  const onRoles = ROLE_ORDER.filter((r) => d[r]?.enabled === true);
  const viaLaunch = f.launch?.onForStudents && !onRoles.includes("student");
  const railwayOn = String(f.railway || "").trim().toLowerCase() === "on";
  if (railwayOn) return { on: "all", text: "on for everyone (Railway)", tone: "green" };
  const parts = [...onRoles.map((r) => MANY[r]), ...(viaLaunch ? ["students (via launch)"] : [])];
  if (!parts.length) {
    const some = (f.adminAccessCount || 0) + (f.railwayIdCount || 0);
    return { on: some ? "some" : "none", text: some ? `off, on for ${some} account${some === 1 ? "" : "s"}` : "off", tone: "sand" };
  }
  const all = f.roles.every((r) => onRoles.includes(r) || (r === "student" && viaLaunch));
  return { on: all ? "all" : "some", text: `on for ${joinList(parts)}`, tone: all ? "green" : "blue" };
}
const date = (d) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "–");

export default function AdminFeatures() {
  const navigate = useNavigate();
  const [flags, setFlags] = useState(null);
  const [error, setError] = useState("");
  const [flag, setFlag] = useState("");
  const [list, setList] = useState(null);
  const [loadingList, setLoadingList] = useState(false);
  const [removing, setRemoving] = useState(null); // account row to reset to default
  const [defaulting, setDefaulting] = useState(null); // { role, enabled }: a role's default
  const [query, setQuery] = useState("");
  const [show, setShow] = useState("all"); // all | on | off | student | brand | employee | organizer
  const [view, setView] = useState("features"); // features | rules (feat/university-rules)

  const loadFlags = useCallback(async () => {
    try {
      const f = await featuresApi.flags();
      setFlags(f);
      setFlag((cur) => cur || f[0]?.flag || "");
    } catch (e) {
      setError(e?.message || "could not load features");
    }
  }, []);
  useEffect(() => { loadFlags(); }, [loadFlags]);

  const loadList = useCallback(async (offset = 0) => {
    if (!flag) return;
    setLoadingList(true);
    try {
      const page = await featuresApi.list(flag, { offset, limit: PAGE });
      setList((prev) => (offset && prev ? { ...page, accounts: [...prev.accounts, ...page.accounts] } : page));
    } catch (e) {
      toast(e?.message || "could not load the list");
    } finally {
      setLoadingList(false);
    }
  }, [flag]);
  useEffect(() => { setList(null); loadList(0); }, [loadList]);

  if (error) return <div className="tdcp k-page"><EmptyState icon="alert" tone="red" title="could not load features" text={error} action={<Button onClick={() => { setError(""); loadFlags(); }}>try again</Button>} /></div>;
  if (!flags) return <div className="tdcp k-page"><PageLoading label="loading features…" /></div>;

  const f = flags.find((x) => x.flag === flag);
  const remove = async (reason) => {
    await featuresApi.setState(removing.id, flag, "default", reason); // throws: the dialog shows the error
    toast(`${f.label} for ${removing.name || "the account"}: back to the default: saved`);
    setRemoving(null);
    await Promise.all([loadList(0), loadFlags()]);
  };
  const saveDefault = async (reason) => {
    await featuresApi.setDefault(flag, defaulting.enabled, reason, defaulting.role); // throws: the dialog shows the error
    toast(`${f.label}: ${defaulting.enabled ? "on" : "off"} for every ${ONE[defaulting.role]}: saved`);
    setDefaulting(null);
    await loadFlags();
  };
  // the default per role this feature has one for: { student: { enabled, set, reason, setAt, setBy }, brand: … }
  const defaults = defaultsOf(f);
  const roleDefaults = ROLE_ORDER.filter((r) => defaults[r]);
  const q = query.trim().toLowerCase();
  const visible = flags.filter((x) => {
    const st = statusOf(x);
    if (show === "on" && st.on === "none") return false;
    if (show === "off" && st.on !== "none") return false;
    if (ROLE_ORDER.includes(show) && !x.roles.includes(show)) return false;
    return !q || `${x.label} ${x.flag} ${infoOf(x.flag).what}`.toLowerCase().includes(q);
  });
  const counts = { on: flags.filter((x) => statusOf(x).on !== "none").length, off: flags.filter((x) => statusOf(x).on === "none").length };
  const groups = AREAS.map((a) => ({ ...a, items: visible.filter((x) => infoOf(x.flag).area === a.id) })).filter((g) => g.items.length);

  const columns = [
    { key: "name", label: "account", render: (r) => (r.role
      ? <button type="button" className="k-linkbtn" style={{ background: "none", border: 0, padding: 0, color: "inherit", textDecoration: "underline", cursor: "pointer", font: "inherit", textAlign: "left" }} onClick={() => navigate(`/admin/users/${r.role}/${r.id}`)}>{r.name || "(no name)"}</button>
      : r.name) },
    { key: "role", label: "role", render: (r) => ROLE_LABEL[r.role] || r.role || "–" },
    { key: "university", label: "university", render: (r) => r.university || "–" },
    { key: "forced", label: "state", render: (r) => (r.forced === "off" ? <Pill tone="red">forced off</Pill> : <Pill tone="green">forced on</Pill>) },
    { key: "setBy", label: "set by", render: (r) => r.setBy?.name || "admin" },
    { key: "reason", label: "reason", style: { maxWidth: 320, overflowWrap: "anywhere" } },
    { key: "setAt", label: "when", render: (r) => date(r.setAt) },
    { key: "rail", label: "", render: (r) => (r.fromRailway ? <Pill tone="blue" title="also listed in Railway">also in Railway</Pill> : null) },
    { key: "act", label: "", render: (r) => <Button size="sm" variant="secondary" icon="refresh" onClick={() => setRemoving(r)} aria-label={`reset ${f?.label} to default for ${r.name || "account"}`}>reset to default</Button> },
  ];

  const viewSwitch = <Segmented label="view" value={view} onChange={setView} options={[{ value: "features", label: "features" }, { value: "rules", label: "university rules" }, { value: "version", label: "app version" }]} />;
  if (view === "version") {
    return (
      <div className="tdcp k-page" data-screen="admin-features">
        <PageHeader title="features" sub="Ask phones on an old app version to update: a banner, or a full screen below the minimum." />
        <div style={{ margin: "4px 0 14px" }}>{viewSwitch}</div>
        <AppVersionCard />
      </div>
    );
  }
  if (view === "rules") {
    return (
      <div className="tdcp k-page" data-screen="admin-features">
        <PageHeader title="features" sub="Switch a feature off for the students of some universities. Counts only: no student is named here." />
        <div style={{ margin: "4px 0 14px" }}>{viewSwitch}</div>
        <UniversityRules />
      </div>
    );
  }
  return (
    <div className="tdcp k-page" data-screen="admin-features">
      <PageHeader title="features" sub="Turn app features on or off. Pick a feature to see who has it: switch it for a whole role (all students, brands…), or for one account from its profile's features tab." actions={<Button variant="secondary" icon="refresh" onClick={() => { loadFlags(); loadList(0); }}>Refresh</Button>} />
      <div style={{ margin: "4px 0 10px" }}>{viewSwitch}</div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", margin: "4px 0 14px" }}>
        <SearchInput placeholder="search features" aria-label="search features" value={query} onChange={(e) => setQuery(e.target.value)} style={{ flex: "1 1 240px", maxWidth: 360 }} />
        <Segmented label="show" value={show} onChange={setShow} options={[
          { value: "all", label: "all", count: flags.length },
          { value: "on", label: "on", count: counts.on },
          { value: "off", label: "off", count: counts.off },
          { value: "student", label: "students" },
          { value: "brand", label: "brands" },
          { value: "employee", label: "employers" },
          { value: "organizer", label: "organizers" },
        ]} />
      </div>
      <div className="af-layout" style={{ display: "grid", gridTemplateColumns: "minmax(280px, 380px) minmax(0, 1fr)", gap: 16, alignItems: "start" }}>
      <nav aria-label="features" data-testid="feature-list" style={{ maxHeight: "calc(100vh - 220px)", overflowY: "auto", position: "sticky", top: 12, paddingRight: 4 }}>
        {!groups.length && <EmptyState icon="search" title="no feature matches" text="try another word or filter" />}
        {groups.map((g) => (
          <section key={g.id} style={{ marginBottom: 14 }}>
            <div className="k-hint" style={{ fontWeight: 700, textTransform: "uppercase", letterSpacing: ".04em", margin: "0 0 6px 4px" }}>{g.label}</div>
            {g.items.map((x) => {
              const st = statusOf(x);
              const active = x.flag === flag;
              return (
                <button key={x.flag} type="button" onClick={() => setFlag(x.flag)} aria-current={active ? "true" : undefined} data-flag={x.flag}
                  style={{ display: "block", width: "100%", textAlign: "left", font: "inherit", color: "inherit", cursor: "pointer", marginBottom: 6, padding: "10px 12px", borderRadius: 14, border: `1px solid ${active ? "#111" : "#ECE7DA"}`, background: active ? "#FFF6DC" : "#fff" }}>
                  <span style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "space-between" }}>
                    <strong style={{ fontSize: 14 }}>{x.label}</strong>
                    <Pill tone={st.tone} dot>{st.on === "none" ? "off" : st.on === "all" ? "on" : "partly on"}</Pill>
                  </span>
                  {infoOf(x.flag).what && <span className="k-hint" style={{ display: "block", marginTop: 3 }}>{infoOf(x.flag).what}</span>}
                </button>
              );
            })}
          </section>
        ))}
      </nav>
      <div style={{ minWidth: 0 }}>
      {f && (
        <Card style={{ margin: "0 0 16px" }}>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
            <strong style={{ fontSize: 18 }}>{f.label}</strong>
            <Pill tone={statusOf(f).tone} dot>{statusOf(f).text}</Pill>
          </div>
          {infoOf(f.flag).what && <p style={{ margin: "8px 0 4px" }} data-testid="feature-what">{infoOf(f.flag).what}</p>}
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginTop: 6 }}>
            <span className="k-hint">for {f.roles.map((r) => ROLE_LABEL[r] || r).join(" / ")} accounts</span>
            {f.killed ? <Pill tone="red">kill switch on in Railway: off for everyone</Pill> : <Pill tone="sand">Railway: {f.railway || "not set"}</Pill>}
            {f.railwayIdCount > 0 && <Pill tone="blue">also on through Railway: {f.railwayIdCount} id{f.railwayIdCount === 1 ? "" : "s"}</Pill>}
            {/* r11: a flag a launch switch covers says so (the server: f.launch { by, onForStudents }) */}
            {f.launch?.by === "launchV2" && (f.launch.onForStudents ? <Pill tone="green">on for students via Launch: all v2 features</Pill> : <Pill tone="sand">Launch: all v2 features is off for students</Pill>)}
            {f.launch?.by === "launchLinks" && (f.launch.onForStudents ? <Pill tone="green">on for students via Launch: gettdc.pk links</Pill> : <Pill tone="sand">off: waits for Launch: gettdc.pk links</Pill>)}
          </div>
          {roleDefaults.map((role) => {
            const d = defaults[role];
            const on = d.enabled === true;
            return (
              <div key={role} data-testid={role === "student" ? "student-default" : `${role}-default`} data-role={role} style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginTop: 14, paddingTop: 14, borderTop: "1px solid #ECE7DA" }}>
                <Switch
                  checked={on}
                  disabled={f.killed}
                  label={`${f.label}: default for all ${MANY[role]} ${on ? "on" : d.enabled === false ? "off" : "not set"}`}
                  onClick={() => setDefaulting({ role, enabled: !on, push: !!d.push })}
                />
                <strong>default for all {MANY[role]}</strong>
                <Pill tone={on ? "green" : d.enabled === false ? "red" : "sand"}>{on ? (d.set ? "on" : "on by default") : d.enabled === false ? "off" : d.push ? "off: Railway decides" : "not set: Railway decides"}</Pill>
                {d.set && d.setAt && <span className="k-hint" style={{ flexBasis: "100%" }}>set {d.enabled ? "on" : "off"} by {d.setBy?.name || "admin"} on {date(d.setAt)}: “{d.reason}”</span>}
                <span className="k-hint" style={{ flexBasis: "100%" }}>{cap(MANY[role])} forced off stay off. Only {MANY[role]} are affected.{d.push ? " Off: the Railway rules decide, as before this switch." : ""}{f.killed ? " The Railway kill switch is on: off for everyone." : ""}</span>
              </div>
            );
          })}
        </Card>
      )}
      {f?.flag === "resumeTemplatesV2" && <HiddenTemplates key="hidden-templates" />}
      {f?.flag === "metaSheetEarlyV1" && <MetaSheetAbCard key="meta-sheet-ab" />}
      <Table
        label={`accounts forced on or off for ${f?.label || "this feature"}`}
        columns={columns}
        rows={list?.accounts || []}
        rowKey={(r) => r.id}
        loading={!list && loadingList}
        minWidth={980}
        empty={<EmptyState icon="settings" title={`no account is forced on or off for ${f?.label || "this feature"}`} text="Force one from a profile's features tab, or select accounts on a list and use Features…" />}
      />
      {list && list.accounts.length < list.total && (
        <div style={{ marginTop: 12 }}><Button variant="secondary" onClick={() => loadList(list.accounts.length)} loading={loadingList}>load more ({list.total - list.accounts.length} left)</Button></div>
      )}
      </div>
      </div>
      <style>{"@media (max-width: 900px) { .tdcp .af-layout { grid-template-columns: 1fr !important; } .tdcp .af-layout > nav { position: static !important; max-height: none !important; } }"}</style>
      {removing && (
        <FeatureReasonDialog
          title={`reset ${f?.label} to default`}
          sub={`for ${removing.name || "this account"}: the default decides again (forced ${removing.forced === "off" ? "off" : "on"} until now)`}
          confirmLabel="reset to default"
          onConfirm={remove}
          onClose={() => setRemoving(null)}
        />
      )}
      {defaulting && (
        <FeatureReasonDialog
          title={`turn ${defaulting.enabled ? "on" : "off"} ${f?.label} for every ${ONE[defaulting.role]}`}
          sub={defaulting.enabled
            ? `Every ${ONE[defaulting.role]} gets it, except those an admin forced off. Only ${MANY[defaulting.role]} are affected.`
            : defaulting.push
              ? `Back to the Railway rules for every ${ONE[defaulting.role]}, as before this switch: only ${MANY[defaulting.role]} the Railway value covers keep it, and those an admin forced on. Only ${MANY[defaulting.role]} are affected.`
              : `Every ${ONE[defaulting.role]} loses it, also those on the Railway list, except those an admin forced on. Only ${MANY[defaulting.role]} are affected.`}
          confirmLabel={`turn ${defaulting.enabled ? "on" : "off"} for every ${ONE[defaulting.role]}`}
          onConfirm={saveDefault}
          onClose={() => setDefaulting(null)}
        />
      )}
    </div>
  );
}
