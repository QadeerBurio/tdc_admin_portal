// eventCreator/Team.js — Phase 3a (flag eventTeamV1): the workspace team (owner only) and the invitation link page.
//   Team        invite by e-mail as a manager (create, edit and submit events, see registrations) or check-in staff
//               (only the check-in screen, for the events picked); change a role, remove someone (at once), cancel an
//               invitation. The link works once and expires in 7 days.
//   InvitePage  /event-creator/invite/:token: what the invitation is, then log in (or sign up with the invited e-mail)
//               and accept. Works signed out (AppNavigator) and signed in (EventCreator).
import React, { useCallback, useContext, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import axios from "axios";
import { AuthContext } from "../../context/AuthContext";
import { API_BASE } from "../../config/api";
import { Button, Card, EmptyState, Field, Input, Modal, PageHeader, PageLoading, Pill, Select, Table, toast, confirmDialog } from "../../portal/kit";
import * as ec from "./ecApi";

const ROLE_HELP = {
  manager: "create, edit and submit events; see registrations and export them",
  checkin: "only the check-in screen, for the events you pick: no registrations list, no export, no answers",
};

function EventPicker({ events, value, onChange }) {
  return (
    <fieldset style={{ border: 0, padding: 0, margin: 0 }}>
      <legend style={{ fontWeight: 600, marginBottom: 6 }}>events they check in for</legend>
      {!events.length && <p className="muted">publish an event first.</p>}
      {events.map((e) => (
        <label key={e.id} style={{ display: "flex", gap: 8, alignItems: "center", padding: "4px 0" }}>
          <input type="checkbox" checked={value.includes(e.id)} onChange={(x) => onChange(x.target.checked ? [...value, e.id] : value.filter((v) => v !== e.id))} />
          <span>{e.title || "untitled"}</span>
        </label>
      ))}
    </fieldset>
  );
}

export function Team({ wid }) {
  const [state, setState] = useState({ loading: true });
  const [events, setEvents] = useState([]);
  const [form, setForm] = useState({ email: "", role: "manager", draftIds: [] });
  const [busy, setBusy] = useState(false);
  const [lastLink, setLastLink] = useState(null);
  const [editing, setEditing] = useState(null);
  const load = useCallback(() => ec.team(wid).then((data) => setState({ loading: false, data })).catch((e) => setState({ loading: false, error: ec.errorText(e) })), [wid]);
  useEffect(() => { load(); ec.listEvents(wid, {}).then((d) => setEvents((d?.items || []).filter((x) => x.published))).catch(() => setEvents([])); }, [wid, load]);
  const titleOf = (id) => events.find((e) => e.id === id)?.title || "an event";

  const send = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const r = await ec.invite(wid, { email: form.email.trim(), role: form.role, draftIds: form.role === "checkin" ? form.draftIds : [] });
      setLastLink({ email: r.invite.email, url: r.inviteUrl, emailed: r.emailed });
      setForm({ email: "", role: "manager", draftIds: [] });
      toast(r.emailed ? "invitation sent" : "invitation made: copy the link");
      load();
    } catch (err) { toast(ec.errorText(err), "error"); } finally { setBusy(false); }
  };
  const act = async (fn, ok) => { try { const r = await fn(); if (r?.members) setState({ loading: false, data: r }); else load(); toast(ok); } catch (err) { toast(ec.errorText(err), "error"); } };
  const remove = async (m) => { if (await confirmDialog(`remove ${m.name || m.email}? they lose access right away.`, { confirmLabel: "remove", tone: "danger" })) act(() => ec.removeMember(wid, m.id), "removed"); };
  const revoke = async (i) => { if (await confirmDialog(`cancel the invitation to ${i.email}? the link stops working.`, { confirmLabel: "cancel invitation", tone: "danger" })) act(() => ec.revokeInvite(wid, i.id), "invitation cancelled"); };

  if (state.loading) return <PageLoading />;
  if (state.error) return <EmptyState icon="alert" tone="red" title="couldn't load the team" text={state.error} />;
  const { members, invites, limit } = state.data;
  const roleCell = (x) => <><Pill tone={x.role === "manager" ? "purple" : "green"}>{ec.ROLE_LABEL[x.role]}</Pill>{x.role === "checkin" && <div className="muted" style={{ fontSize: 12 }}>{x.draftIds.map(titleOf).join(", ")}</div>}</>;
  return (
    <>
      <PageHeader title="team" sub={`people who help run this workspace's events. up to ${limit} members and invitations.`} />
      <Card title="invite someone" icon="mail" tone="sky">
        <form onSubmit={send} noValidate style={{ display: "grid", gap: 10, maxWidth: 520 }}>
          <Field label="e-mail" htmlFor="t-email"><Input id="t-email" type="email" value={form.email} onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))} placeholder="name@example.com" /></Field>
          <Field label="role" hint={ROLE_HELP[form.role]} htmlFor="t-role">
            <Select id="t-role" value={form.role} onChange={(e) => setForm((f) => ({ ...f, role: e.target.value }))}><option value="manager">manager</option><option value="checkin">check-in staff</option></Select>
          </Field>
          {form.role === "checkin" && <EventPicker events={events} value={form.draftIds} onChange={(draftIds) => setForm((f) => ({ ...f, draftIds }))} />}
          <Button type="submit" loading={busy} disabled={!form.email.trim() || (form.role === "checkin" && !form.draftIds.length)}>send invitation</Button>
          <p className="muted" style={{ fontSize: 13, margin: 0 }}>the link works once and expires in 7 days. they log in with that e-mail (or make an account with it) to join.</p>
        </form>
        {lastLink && (
          <div className="alert" role="status" style={{ marginTop: 12 }}>
            {lastLink.emailed ? `e-mailed to ${lastLink.email}. ` : `the e-mail to ${lastLink.email} didn't go out: send them this link. `}
            <Input readOnly value={lastLink.url} aria-label="invitation link" onFocus={(e) => e.target.select()} style={{ marginTop: 6 }} />
            <Button size="sm" variant="secondary" style={{ marginTop: 6 }} onClick={() => navigator.clipboard?.writeText(lastLink.url).then(() => toast("link copied")).catch(() => {})}>copy link</Button>
          </div>
        )}
      </Card>
      <Card title="members" icon="users" tone="purple">
        <Table label="team members" minWidth={560} rows={members} rowKey={(m) => m.id} empty={<p className="muted">nobody yet: you're the owner.</p>} columns={[
          { key: "name", label: "name", render: (m) => <><b>{m.name}</b><div className="muted" style={{ fontSize: 12 }}>{m.email}</div></> },
          { key: "role", label: "role", render: roleCell },
          { key: "actions", label: "", render: (m) => <div style={{ display: "flex", gap: 6 }}><Button size="sm" variant="secondary" onClick={() => setEditing({ ...m })}>change role</Button><Button size="sm" variant="secondary" onClick={() => remove(m)}>remove</Button></div> },
        ]} />
      </Card>
      {!!invites.length && (
        <Card title="invitations waiting" icon="clock" tone="sand">
          <Table label="pending invitations" minWidth={560} rows={invites} rowKey={(i) => i.id} columns={[
            { key: "email", label: "e-mail" },
            { key: "role", label: "role", render: roleCell },
            { key: "expiresAt", label: "expires", render: (i) => ec.karachi(i.expiresAt) },
            { key: "actions", label: "", render: (i) => <Button size="sm" variant="secondary" onClick={() => revoke(i)}>cancel</Button> },
          ]} />
        </Card>
      )}
      {editing && (
        <Modal title={`role for ${editing.name || editing.email}`} onClose={() => setEditing(null)} footer={<>
          <Button variant="secondary" onClick={() => setEditing(null)}>close</Button>
          <Button disabled={editing.role === "checkin" && !editing.draftIds.length} onClick={() => { const m = editing; setEditing(null); act(() => ec.changeMember(wid, m.id, { role: m.role, draftIds: m.role === "checkin" ? m.draftIds : [] }), "role changed"); }}>save</Button>
        </>}>
          <Field label="role" hint={ROLE_HELP[editing.role]} htmlFor="t-edit-role">
            <Select id="t-edit-role" value={editing.role} onChange={(e) => setEditing((m) => ({ ...m, role: e.target.value }))}><option value="manager">manager</option><option value="checkin">check-in staff</option></Select>
          </Field>
          {editing.role === "checkin" && <EventPicker events={events} value={editing.draftIds} onChange={(draftIds) => setEditing((m) => ({ ...m, draftIds }))} />}
        </Modal>
      )}
    </>
  );
}

// ── the invitation link ─────────────────────────────────────────────────────
const done = () => { try { localStorage.removeItem(ec.PENDING_INVITE_KEY); } catch { /* private mode */ } };
export function InvitePage({ onJoined }) {
  const { token } = useParams();
  const { user, login } = useContext(AuthContext);
  const navigate = useNavigate();
  const [state, setState] = useState({ loading: true });
  const [form, setForm] = useState({ name: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    try { localStorage.setItem(ec.PENDING_INVITE_KEY, token); } catch { /* private mode */ }
    ec.invitePreview(token).then((d) => setState({ loading: false, data: d })).catch((e) => {
      try { localStorage.removeItem(ec.PENDING_INVITE_KEY); } catch { /* private mode */ }
      setState({ loading: false, error: ec.errorText(e, "this invitation link isn't valid") });
    });
  }, [token]);

  // signed in with another e-mail: don't keep sending this account back to the link
  const wrongAccount = !!(user && state.data && String(user.email || "").toLowerCase() !== state.data.invite.email);
  useEffect(() => { if (wrongAccount) done(); }, [wrongAccount]);

  const accept = async () => {
    setBusy(true); setError("");
    try {
      const r = await ec.acceptInvite(token);
      done();
      try { localStorage.setItem("tdc.eventCreator.workspace", r.workspace.id); } catch { /* private mode */ }
      toast(`you joined ${r.workspace.name}`);
      if (onJoined) await onJoined();
      navigate(r.role === "checkin" ? "/event-creator/check-in" : "/event-creator", { replace: true });
    } catch (e) { setError(ec.errorText(e)); } finally { setBusy(false); }
  };
  const signup = async (e) => {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      const email = state.data.invite.email;
      await ec.inviteSignup(token, { name: form.name.trim(), password: form.password });
      const res = await axios.post(`${API_BASE}/auth/login`, { email, password: form.password });
      await login(res.data.token, res.data.user); // the signed-in portal opens this page again and accepts
    } catch (err) { setError(ec.errorText(err)); setBusy(false); }
  };

  if (state.loading) return <PageLoading label="opening the invitation…" />;
  if (state.error) return <EmptyState icon="alert" tone="red" title="this invitation can't be used" text={state.error} action={<Link className="tdcp-btn tdcp-btn-secondary" to={user ? "/event-creator" : "/login?portal=events"}>{user ? "open the events portal" : "log in"}</Link>} />;
  const { invite, hasAccount } = state.data;
  const mine = user && String(user.email || "").toLowerCase() === invite.email;
  return (
    <Card title={`join ${invite.workspace}`} icon="users" tone="purple">
      <p style={{ marginTop: 0 }}>you're invited as <b>{ec.ROLE_LABEL[invite.role]}</b>: {ROLE_HELP[invite.role]}.</p>
      <p className="muted" style={{ fontSize: 13 }}>for {invite.email} · expires {ec.karachi(invite.expiresAt)}</p>
      {error && <div className="alert alert-error" role="alert">{error}</div>}
      {user ? (
        mine ? <Button onClick={accept} loading={busy}>accept and join</Button> : (
          <p className="alert alert-error" role="alert">you're logged in as {user.email}. log out and log in with {invite.email} to accept.</p>
        )
      ) : hasAccount ? (
        <Link className="tdcp-btn tdcp-btn-primary" to="/login?portal=events">log in with {invite.email}</Link>
      ) : (
        <form onSubmit={signup} noValidate style={{ display: "grid", gap: 10, maxWidth: 420 }}>
          <Field label="your name" htmlFor="i-name"><Input id="i-name" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} maxLength={120} /></Field>
          <Field label="password" hint="upper and lower case letters and a number (6+ characters)" htmlFor="i-pass"><Input id="i-pass" type="password" value={form.password} onChange={(e) => setForm((f) => ({ ...f, password: e.target.value }))} autoComplete="new-password" /></Field>
          <Button type="submit" loading={busy} disabled={form.name.trim().length < 2 || form.password.length < 6}>make an account and join</Button>
          <p className="muted" style={{ fontSize: 13, margin: 0 }}>an events account with {invite.email}. already have a tdc account? <Link to="/login?portal=events">log in</Link>.</p>
        </form>
      )}
    </Card>
  );
}
