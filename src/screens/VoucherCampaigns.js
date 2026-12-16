import React, { useEffect, useState } from "react";
import VoucherReportDetails from "./VoucherReportDetails";
import Ico from "../portal/Ico";
import QRCode from "qrcode";
import { engagementApi } from "../services/api";
import { Button, Checkbox, Dropdown, Field, Input, Modal, Pill, Select, Textarea, toast, confirmDialog } from "../portal/kit";
import { StepCard } from "./pushUi";

const distributionLabels = {
  open: "Open claim", promo: "Unlock code", event_qr: "Event QR", auto: "Automatic issuance",
  draw: "Lucky draw", spin: "Spin to reveal",
};
const scopeLabels = { single: "Single voucher", pick_one: "Pick one brand", pass: "Multi-brand pass" };
const campaignDate = new Intl.DateTimeFormat("en-PK", { timeZone: "Asia/Karachi", dateStyle: "medium", timeStyle: "short" });

function campaignStatus(item, now) {
  if (item.endsAt && Date.parse(item.endsAt) <= now) return ["Ended", "sand"];
  if (!item.active) return ["Inactive", "sand"];
  if (item.startsAt && Date.parse(item.startsAt) > now) return ["Scheduled", "blue"];
  return ["Live", "green"];
}

const empty = { title: "", description: "", scope: "single", distribution: "open", unlockCode: "", triggerKind: "live", triggerValue: "", strategy: "fixed", pool: [], weights: {}, universities: [], groups: [], excludedGroups: [], poolGroups: {},
  gender: "", match: "all", rules: [], exclusions: [], exclusiveGroup: "", priority: "0", payer: "brand", brandPercent: "50", costPerRedemption: "", internalApproval: false, brandApproval: false, giftable: false, completionPoints: "", repeat: false, uses: "4", unlimited: false, frequency: "week", cooldownDays: "0", drawAt: "", startsAt: "", endsAt: "", issueLimit: "", active: true }; // claiming opens at once when nothing needs approving (feat/rewards-forms)
const ruleTypes = [
  ["verified", "Verified student"], ["current_student", "Current student"], ["alumni", "Alumni"],
  ["app_opens", "App opens"], ["active_days", "Distinct days with an app open"],
  ["last_active", "Active within"], ["inactive", "Inactive for"],
  ["streak", "Current streak"], ["referrals", "Verified referrals"],
  ["badge_count", "Badge count"], ["badge", "Specific badge"], ["level", "Crew level"],
  ["signup_before", "Signed up before"], ["signup_after", "Signed up on or after"],
];
const hasWindow = metric => ["app_opens", "active_days", "last_active", "inactive"].includes(metric);
const hasCount = metric => ["app_opens", "active_days", "streak", "referrals", "badge_count"].includes(metric);
const hasValue = metric => ["badge", "level", "signup_before", "signup_after"].includes(metric);
const emptyGroup = { name: "", kind: "rule", universities: [], cities: [], gender: "", students: [], csv: "" };
const dateValue = value => value ? `${value}:00+05:00` : undefined;

export default function VoucherCampaigns({ vouchers }) {
  const [campaigns, setCampaigns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [universities, setUniversities] = useState([]);
  const [cities, setCities] = useState([]);
  const [groups, setGroups] = useState([]);
  const [groupOpen, setGroupOpen] = useState(false);
  const [group, setGroup] = useState(emptyGroup);
  const [editingGroup, setEditingGroup] = useState(null); // the group being edited (feat/rewards-forms)
  const [studentQuery, setStudentQuery] = useState("");
  const [students, setStudents] = useState([]);
  const [form, setForm] = useState(empty);
  const [open, setOpen] = useState(false);
  const [eventQr, setEventQr] = useState(null);
  const [report, setReport] = useState(null);
  const [reportCampaign, setReportCampaign] = useState(null);
  const [range, setRange] = useState({ from: "", to: "" });
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState("");

  async function load() {
    setLoading(true);
    try {
      const [campaignList, groupList] = await Promise.all([engagementApi.listVoucherCampaigns(), engagementApi.listVoucherGroups()]);
      setCampaigns(campaignList);
      setGroups(groupList);
      setLoadError("");
    } catch {
      setLoadError("Could not load voucher campaigns.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { load(); }, []);
  useEffect(() => {
    if (open || groupOpen) engagementApi.rewardAudienceOptions().then(result => {
      setUniversities(result.universities || []);
      setCities(result.cities || []);
    })
      .catch(() => toast("Could not load universities.", "bad"));
  }, [open, groupOpen]);

  useEffect(() => {
    if ((!open && (!groupOpen || group.kind !== "manual")) || studentQuery.trim().length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      engagementApi.searchRewardStudents(studentQuery.trim(), controller.signal).then(result => {
        if (!controller.signal.aborted) setStudents(Array.isArray(result) ? result : result.students || []);
      }).catch(() => { if (!controller.signal.aborted) toast("Could not find students.", "bad"); });
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [open, groupOpen, group.kind, studentQuery]);


  const set = (key, value) => setForm(previous => ({ ...previous, [key]: value }));
  async function save() {
    if (busy) return;
    setBusy(true);
    try {
      const created = await engagementApi.createVoucherCampaign({
        title: form.title, description: form.description, scope: form.scope, distribution: form.distribution, unlockCode: form.unlockCode, strategy: form.strategy, active: !form.internalApproval && !form.brandApproval ? form.active : false,
        trigger: form.distribution === "auto" ? {
          kind: form.triggerKind,
          value: ["inactive", "streak", "referral"].includes(form.triggerKind) ? Number(form.triggerValue) : form.triggerValue,
        } : undefined,
        startsAt: dateValue(form.startsAt), endsAt: dateValue(form.endsAt), drawAt: dateValue(form.drawAt),
        giftable: form.giftable, exclusiveGroup: form.exclusiveGroup, priority: Number(form.priority),
        funding: { payer: form.payer, brandPercent: Number(form.brandPercent), costPerRedemption: Number(form.costPerRedemption) },
        approval: { internalRequired: form.internalApproval, brandRequired: form.brandApproval },
        usage: form.scope === "single" && form.repeat ? {
          uses: Number(form.uses), unlimited: form.unlimited, frequency: form.frequency, cooldownDays: Number(form.cooldownDays),
        } : undefined,
        completionPoints: form.scope === "pass" && form.completionPoints !== "" ? Number(form.completionPoints) : 0,
        issueLimit: form.issueLimit === "" ? undefined : Number(form.issueLimit),
        eligibility: { match: form.match, rules: form.rules.map(rule => ({ ...rule, days: Number(rule.days), minimum: Number(rule.minimum) })),
          excludedStudents: form.exclusions.map(item => item._id) },
        groups: form.groups, excludedGroups: form.excludedGroups, audience: { universities: form.universities, genders: form.gender ? [form.gender] : [] },
        pool: form.pool.map(reward => ({ reward, weight: Number(form.weights[reward] || 1), group: form.poolGroups[reward] || undefined })),
      });
      setOpen(false);
      if (created.distribution === "event_qr") {
        try {
          const url = await QRCode.toDataURL(`tdc-voucher-event:${created._id}:${form.unlockCode.trim().toUpperCase()}`, { width: 400, margin: 3 });
          setEventQr({ url, title: created.title });
        } catch { toast("Campaign saved. Could not generate the event QR.", "bad"); }
      }
      await load();
    } catch (error) {
      toast(error?.response?.data?.message || "Could not create the campaign.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function toggle(item) {
    setBusy(true);
    try {
      await engagementApi.setVoucherCampaignActive(item._id, !item.active);
      await load();
    } catch (error) {
      toast(error?.response?.data?.message || "Could not change campaign status.", "bad");
    } finally {
      setBusy(false);
    }
  }

  const setGroupField = (key, value) => setGroup(previous => ({ ...previous, [key]: value }));
  async function saveGroup() {
    if (busy) return;
    setBusy(true);
    try {
      const audience = group.kind === "manual" ? { students: group.students.map(item => item._id) }
        : group.kind === "rule" ? { universities: group.universities, cities: group.cities, genders: group.gender ? [group.gender] : [] } : {};
      // an e-mail list being edited keeps its e-mails unless a new list is given
      const payload = { name: group.name, kind: group.kind, audience, ...(editingGroup && group.kind === "upload" && !group.csv.trim() ? {} : { csv: group.csv }) };
      if (editingGroup) await engagementApi.updateVoucherGroup(editingGroup._id, payload);
      else await engagementApi.createVoucherGroup(payload);
      setGroupOpen(false);
      setEditingGroup(null);
      toast(editingGroup ? "Group saved. Campaigns using it follow the new members from the next claim." : "Group created.", "ok");
      await load();
    } catch (error) {
      toast(error?.response?.data?.message || "Could not save the group.", "bad");
    } finally {
      setBusy(false);
    }
  }

  function editGroup(item) {
    setEditingGroup(item);
    setGroup({ ...emptyGroup, name: item.name, kind: item.kind, csv: "",
      universities: (item.audience?.universities || []).map(String), cities: item.audience?.cities || [],
      gender: (item.audience?.genders || [])[0] || "",
      students: (item.audience?.students || []).map((id, i) => ({ _id: String(id), name: `saved student ${i + 1}` })) });
    setStudents([]); setStudentQuery(""); setGroupOpen(true);
  }

  async function removeGroup(item) {
    if (!(await confirmDialog(`Delete the group "${item.name}"? This cannot be undone.`))) return;
    setBusy(true);
    try {
      await engagementApi.deleteVoucherGroup(item._id);
      toast("Group deleted.", "ok");
      await load();
    } catch (error) {
      toast(error?.response?.data?.message || "Could not delete the group.", "bad");
    } finally {
      setBusy(false);
    }
  }

  const membersLabel = (item) => item.kind === "upload"
    ? `${Number(item.members || 0).toLocaleString()} of ${Number(item.listed || 0).toLocaleString()} e-mails joined`
    : `${Number(item.members || 0).toLocaleString()} member${item.members === 1 ? "" : "s"}`;
  const kindLabel = { rule: "Saved rules", manual: "Selected students", upload: "E-mail list" };

  async function review(item, action) {
    setBusy(true);
    try {
      await engagementApi.reviewVoucherCampaign(item._id, action);
      await load();
    } catch (error) {
      toast(error?.response?.data?.message || "Could not update approval.", "bad");
    } finally {
      setBusy(false);
    }
  }

  async function loadReport(item, dates = {}) {
    setReportCampaign(item);
    setReport(null);
    setBusy(true);
    try {
      setReport(await engagementApi.getVoucherCampaignReport(item._id, { from: dates.from || undefined, to: dates.to || undefined }));
    } catch (error) {
      toast(error?.response?.data?.message || "Could not load the report.", "bad");
    } finally {
      setBusy(false);
    }
  }

  const voucherOptions = vouchers.map(item => ({
    value: item._id, label: item.title, hint: item.brands?.[0]?.brandName || item.brands?.[0]?.name,
  }));

  const now = Date.now();
  const visibleCampaigns = campaigns.filter(item =>
    (!statusFilter || campaignStatus(item, now)[0] === statusFilter) &&
    (item.title || "").toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <section className="rw-campaigns" aria-labelledby="rw-campaigns">
      <header className="rw-campaigns-header">
        <div className="rw-campaigns-title">
          <Ico kind="gift" tone="yellow" size={44} />
          <div>
            <h2 id="rw-campaigns">Voucher campaigns</h2>
            <p>Set how students receive vouchers, manage approvals, and track redemptions.</p>
          </div>
        </div>
        <div className="rw-campaigns-actions">
          <Button size="sm" variant="secondary" onClick={() => { setEditingGroup(null); setGroup(emptyGroup); setStudents([]); setStudentQuery(""); setGroupOpen(true); }}>Create group</Button>
          <Button size="sm" icon="plus" onClick={() => { setForm(empty); setStudents([]); setStudentQuery(""); setOpen(true); }}>Create campaign</Button>
        </div>
      </header>
      {!vouchers.length && <p className="rw-campaigns-note">To create a campaign, create a Brand voucher and enable "Use in campaign pools only".</p>}
      {loadError && <p className="rw-campaigns-note" role="alert">{loadError} <Button size="sm" variant="secondary" onClick={load}>Retry</Button></p>}
      {!!campaigns.length && (
        <div className="rw-campaigns-filter">
          <Field label="Search campaigns" htmlFor="vc-search"><Input id="vc-search" type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Campaign name" /></Field>
          <Field label="Status" htmlFor="vc-status">
            <Select id="vc-status" value={statusFilter} onChange={event => setStatusFilter(event.target.value)}>
              <option value="">All statuses</option>
              {["Live", "Scheduled", "Inactive", "Ended"].map(status => <option key={status}>{status}</option>)}
            </Select>
          </Field>
        </div>
      )}
      {loading && <p className="rw-campaigns-note" role="status">Loading campaigns...</p>}
      {!loading && !loadError && !visibleCampaigns.length && (
        <p className="rw-campaigns-note">{campaigns.length ? "No campaigns match these filters." : "No campaigns yet."}</p>
      )}
      <div className="rw-campaigns-grid">
        {visibleCampaigns.map(item => {
          const [status, tone] = campaignStatus(item, now);
          const approval = item.approval;
          const brandsApproved = approval?.brandApprovals?.length || 0;
          const brandsRequired = approval?.requiredBrands?.length || 0;
          const internalPending = approval?.internalRequired && approval.internalState !== "approved";
          const brandPending = approval?.brandRequired && brandsApproved < brandsRequired;
          return (
            <article className="rw-campaign-card" key={item._id}>
              <div className="rw-campaign-card-head">
                <h3>{item.title}</h3>
                <Pill tone={tone}>{status}</Pill>
                {(internalPending || brandPending) && <Pill tone="orange">Needs approval</Pill>}
              </div>
              <p className="rw-campaign-meta">{distributionLabels[item.distribution || "open"]} &middot; {scopeLabels[item.scope || "single"]}</p>
              {(item.startsAt || item.endsAt) && <p className="rw-campaign-meta">
                {item.startsAt ? `Opens ${campaignDate.format(new Date(item.startsAt))}` : ""}
                {item.startsAt && item.endsAt ? " · " : ""}
                {item.endsAt ? `Closes ${campaignDate.format(new Date(item.endsAt))}` : ""} (PKT)
              </p>}
              <dl className="rw-campaign-totals">
                <div><dt>Issued</dt><dd>{Number(item.issued || 0).toLocaleString()}{item.issueLimit ? ` / ${item.issueLimit.toLocaleString()}` : ""}</dd></div>
                <div><dt>Redeemed</dt><dd>{Number(item.redeemed || 0).toLocaleString()}</dd></div>
              </dl>
              {(approval?.internalRequired || approval?.brandRequired) && <div className="rw-campaign-approvals">
                {approval.internalRequired && <Pill tone={internalPending ? "yellow" : "green"}>Internal {approval.internalState}</Pill>}
                {approval.brandRequired && <Pill tone={brandPending ? "yellow" : "green"}>{brandsApproved}/{brandsRequired} brands approved</Pill>}
              </div>}
              {(internalPending || brandPending) && <p className="rw-campaign-meta" data-testid="approval-explainer">
                Waiting for {[internalPending && "a second admin to approve", brandPending && `${brandsRequired - brandsApproved} brand${brandsRequired - brandsApproved === 1 ? "" : "s"} to approve in their portal`].filter(Boolean).join(" and ")}. Students can't claim it yet.
              </p>}
              <div className="rw-campaigns-actions rw-campaign-card-actions">
                {internalPending && (
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => review(item, approval.internalState === "draft" ? "submit" : "approve")}>
                    {approval.internalState === "draft" ? "Submit for review" : "Approve"}
                  </Button>
                )}
                <Button size="sm" variant="secondary" disabled={busy} onClick={() => { setRange({ from: "", to: "" }); loadReport(item); }}>View report</Button>
                <Button size="sm" variant="secondary" disabled={busy}
                  onClick={() => toggle(item)}>{item.active ? "Pause" : "Activate"}</Button>
              </div>
            </article>
          );
        })}
      </div>
      {!!groups.length && (
        <section className="rw-groups" aria-labelledby="vc-groups-title" data-testid="voucher-groups">
          <h3 id="vc-groups-title">Voucher groups</h3>
          <div className="rw-campaigns-grid">
            {groups.map(item => (
              <article className="rw-campaign-card" key={item._id}>
                <div className="rw-campaign-card-head"><h3>{item.name}</h3><Pill tone="sand">{kindLabel[item.kind] || item.kind}</Pill></div>
                <p className="rw-campaign-meta">{membersLabel(item)}</p>
                <p className="rw-campaign-meta">{item.usedBy?.length ? `Used by ${item.usedBy.length} campaign${item.usedBy.length === 1 ? "" : "s"}` : "Not used by any campaign"}</p>
                <div className="rw-campaigns-actions rw-campaign-card-actions">
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => editGroup(item)} aria-label={`edit ${item.name}`}>Edit</Button>
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => removeGroup(item)} aria-label={`delete ${item.name}`}
                    title={item.usedBy?.length ? "Remove it from its campaigns first" : undefined}>Delete</Button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}
      {open && (
        <Modal open title="Create voucher campaign" onClose={() => setOpen(false)}
          footer={<Button onClick={save} loading={busy}>Save campaign</Button>}>
          <StepCard n={1} title="campaign" id="vc-step-campaign" done={!!form.title.trim()}>
          <Field label="Campaign title" htmlFor="vc-title">
            <Input id="vc-title" value={form.title} maxLength={120} onChange={event => set("title", event.target.value)} />
          </Field>
          <Field label="Description" htmlFor="vc-description">
            <Textarea id="vc-description" value={form.description} maxLength={1000} onChange={event => set("description", event.target.value)} />
          </Field>
          <Field label="How students unlock the campaign" htmlFor="vc-distribution">
            <Select id="vc-distribution" value={form.distribution} onChange={event => setForm({ ...form, distribution: event.target.value, strategy: event.target.value === "spin" ? "weighted" : ["auto", "draw"].includes(event.target.value) && form.strategy === "choose" ? "fixed" : form.strategy, scope: event.target.value === "spin" ? "single" : form.scope })}>
              <option value="open">Open to eligible students</option>
              <option value="promo">Unlock code (students type it)</option>
              <option value="event_qr">Event QR</option>
              <option value="auto">Issue automatically</option>
              <option value="draw">Lucky draw</option>
              <option value="spin">Spin to reveal</option>
            </Select>
          </Field>
          {form.distribution === "auto" && (
            <>
              <Field label="Automatic issuance trigger" htmlFor="vc-trigger">
                <Select id="vc-trigger" value={form.triggerKind} onChange={event => setForm({ ...form, triggerKind: event.target.value, triggerValue: "" })}>
                  <option value="live">Campaign goes live</option>
                  <option value="signup">Verified email signup</option>
                  <option value="verified">University verification</option>
                  <option value="birthday">Student birthday (opt-in)</option>
                  <option value="profile_complete">Completion of all sorted cards</option>
                  <option value="first_redemption">First deal redemption</option>
                  <option value="event_ticket">Verified paid event ticket</option>
                  <option value="inactive">Inactivity threshold</option>
                  <option value="level">Crew level reached</option>
                  <option value="badge">Badge earned</option>
                  <option value="streak">Streak threshold</option>
                  <option value="referral">Verified referral threshold (approval required)</option>
                </Select>
              </Field>
              {!["live", "signup", "verified", "profile_complete", "first_redemption", "birthday"].includes(form.triggerKind) && (
                <Field label={form.triggerKind === "event_ticket" ? "Paid event ID" : ["level", "badge"].includes(form.triggerKind) ? "Exact level or badge ID" : "Threshold"} htmlFor="vc-trigger-value">
                  <Input id="vc-trigger-value" value={form.triggerValue} onChange={event => set("triggerValue", event.target.value)}
                    type={["level", "badge", "event_ticket"].includes(form.triggerKind) ? "text" : "number"} min={1} max={365} />
                </Field>
              )}
            </>
          )}
          {["promo", "event_qr"].includes(form.distribution) && (
            <Field label="Unlock code" htmlFor="vc-unlock" hint="6–40 letters, numbers or hyphens. Students type it to unlock the campaign. Keep a copy before saving.">
              <Input id="vc-unlock" value={form.unlockCode} maxLength={40} autoComplete="off" onChange={event => set("unlockCode", event.target.value)} />
            </Field>
          )}
          {form.distribution === "event_qr" && <p className="k-hint">The student claim QR is generated after saving. Students scan it from Rewards in the app.</p>}
          </StepCard>
          <StepCard n={2} title="vouchers" id="vc-step-vouchers" done={form.pool.length > 0}>
          <Field label="Voucher scope" htmlFor="vc-scope">
            <Select id="vc-scope" value={form.scope} onChange={event => setForm({ ...form, scope: event.target.value, pool: [], strategy: "fixed" })}>
              <option value="single">Single voucher</option>
              <option value="pick_one">Multi-brand, pick one at redemption</option>
              <option value="pass">Multi-brand pass, one use per brand</option>
            </Select>
          </Field>
          {form.scope === "single" && (
            <>
              <Checkbox label="Allow repeat use of the assigned voucher" checked={form.repeat} onChange={event => set("repeat", event.target.checked)} />
              {form.repeat && (
                <div className="rw-two">
                  <Checkbox label="Unlimited uses within validity and stock" checked={form.unlimited} onChange={event => set("unlimited", event.target.checked)} />
                  {!form.unlimited && <Field label="Number of uses" htmlFor="vc-uses"><Input id="vc-uses" type="number" min={2} max={100} value={form.uses} onChange={event => set("uses", event.target.value)} /></Field>}
                  <Field label="Redemption frequency" htmlFor="vc-frequency">
                    <Select id="vc-frequency" value={form.frequency} onChange={event => set("frequency", event.target.value)}>
                      <option value="any">Any time</option><option value="day">Once per day</option><option value="week">Once per week</option><option value="month">Once per month</option>
                    </Select>
                  </Field>
                  <Field label="Days between uses" htmlFor="vc-cooldown"><Input id="vc-cooldown" type="number" min={0} max={365} value={form.cooldownDays} onChange={event => set("cooldownDays", event.target.value)} /></Field>
                  <p className="k-hint">Each confirmed use consumes one brand stock unit.</p>
                </div>
              )}
            </>
          )}
          {form.scope === "single" && <Field label="Voucher assignment" htmlFor="vc-strategy">
            <Select id="vc-strategy" value={form.strategy} onChange={event => setForm({ ...form, strategy: event.target.value, pool: [] })}>
              <option value="fixed">Fixed voucher</option>
              {!["auto", "draw", "spin"].includes(form.distribution) && <option value="choose">Student chooses one</option>}
              <option value="equal">Random, equal chance</option>
              <option value="weighted">Random, weighted</option>
              <option value="stock">Random, weighted by stock left</option>
            </Select>
          </Field>}
          <Field label="Voucher pool" htmlFor="vc-pool">
            <Dropdown id="vc-pool" options={voucherOptions} multiple={form.scope !== "single" || form.strategy !== "fixed"}
              value={form.scope === "single" && form.strategy === "fixed" ? form.pool[0] || "" : form.pool}
              onChange={value => set("pool", Array.isArray(value) ? value : value ? [value] : [])} />
          </Field>
          {form.strategy === "weighted" && form.pool.map((id, index) => (
            <Field key={id} label={`Weight for ${voucherOptions.find(option => option.value === id)?.label || "voucher"}`} htmlFor={`vc-weight-${index}`}>
              <Input id={`vc-weight-${index}`} type="number" min={1} max={1000} value={form.weights[id] ?? 1}
                onChange={event => set("weights", { ...form.weights, [id]: event.target.value })} />
            </Field>
          ))}
          {!!groups.length && form.pool.map((id, index) => (
            <Field key={id} label={`Audience tier for ${voucherOptions.find(option => option.value === id)?.label || "voucher"}`} htmlFor={`vc-pool-group-${index}`}>
              <Select id={`vc-pool-group-${index}`} value={form.poolGroups[id] || ""} onChange={event => set("poolGroups", { ...form.poolGroups, [id]: event.target.value })}>
                <option value="">Any eligible student</option>
                {groups.map(group => <option key={group._id} value={group._id}>{group.name}</option>)}
              </Select>
            </Field>
          ))}
          </StepCard>
          <StepCard n={3} title="who can claim" id="vc-step-audience" done={true}>
          <Field label="Excluded groups" htmlFor="vc-excluded-groups" hint="Membership in an excluded group blocks the claim.">
            <Dropdown id="vc-excluded-groups" multiple value={form.excludedGroups} onChange={value => set("excludedGroups", value)}
              options={groups.map(item => ({ value: item._id, label: item.name }))} />
          </Field>
          <Field label="Audience groups" htmlFor="vc-groups" hint="Students must belong to at least one selected group and match the campaign filters.">
            <Dropdown id="vc-groups" multiple value={form.groups} onChange={value => set("groups", value)}
              options={groups.map(item => ({ value: item._id, label: item.name }))} />
          </Field>
          <Field label="Eligible universities" htmlFor="vc-universities" hint="Selected universities require verified students.">
            <Dropdown id="vc-universities" multiple value={form.universities} onChange={value => set("universities", value)}
              options={universities.map(item => ({ value: item._id, label: item.name }))} />
          </Field>
          <Field label="Eligible gender" htmlFor="vc-gender">
            <Select id="vc-gender" value={form.gender} onChange={event => set("gender", event.target.value)}>
              <option value="">All</option><option value="Female">Female only</option><option value="Male">Male only</option>
            </Select>
          </Field>
          </StepCard>
          <StepCard n={4} title="when & how many" id="vc-step-limits" done={true}>
          <div className="rw-two">
            <Field label="Claim window opens (PKT)" htmlFor="vc-start">
              <Input id="vc-start" type="datetime-local" value={form.startsAt} onChange={event => set("startsAt", event.target.value)} />
            </Field>
            <Field label="Claim window closes (PKT)" htmlFor="vc-end">
              <Input id="vc-end" type="datetime-local" value={form.endsAt} onChange={event => set("endsAt", event.target.value)} />
            </Field>
          </div>
          {form.distribution === "draw" && <Field label="Draw time (PKT)" htmlFor="vc-draw">
            <Input id="vc-draw" type="datetime-local" value={form.drawAt} onChange={event => set("drawAt", event.target.value)} />
          </Field>}
          <Field label={form.distribution === "draw" ? "Maximum winners" : "Total campaign issue limit"} htmlFor="vc-limit">
            <Input id="vc-limit" type="number" min={1} value={form.issueLimit} onChange={event => set("issueLimit", event.target.value)} />
          </Field>
          </StepCard>
          <details className="pc-more" data-testid="vc-advanced">
            <summary>Advanced: extra eligibility rules, exclusions, funding, one-per-student key, gifting</summary>
          <section className="rw-brand-settings" aria-label="Advanced campaign eligibility">
            <Field label="Additional eligibility rules" htmlFor="vc-rule-mode">
              <Select id="vc-rule-mode" value={form.match} onChange={event => set("match", event.target.value)}>
                <option value="all">Match all rules</option><option value="any">Match any rule</option>
              </Select>
            </Field>
            {form.rules.map((rule, index) => {
              const updateRule = (key, value) => set("rules", form.rules.map(item => item.id === rule.id ? { ...item, [key]: value } : item));
              return (
                <fieldset className="rw-brand-row" key={rule.id}>
                  <legend>Eligibility rule {index + 1}</legend>
                  <Field label="Condition" htmlFor={`vc-rule-${index}`}>
                    <Select id={`vc-rule-${index}`} value={rule.metric} onChange={event => updateRule("metric", event.target.value)}>
                      {ruleTypes.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
                    </Select>
                  </Field>
                  {hasWindow(rule.metric) && <Field label="Lookback days" htmlFor={`vc-days-${index}`}>
                    <Input id={`vc-days-${index}`} type="number" min={1} max={365} value={rule.days} onChange={event => updateRule("days", event.target.value)} />
                  </Field>}
                  {hasCount(rule.metric) && <Field label="Minimum count" htmlFor={`vc-min-${index}`}>
                    <Input id={`vc-min-${index}`} type="number" min={1} value={rule.minimum} onChange={event => updateRule("minimum", event.target.value)} />
                  </Field>}
                  {hasValue(rule.metric) && <Field label={rule.metric.startsWith("signup_") ? "Date (PKT)" : "Exact badge or level ID"} htmlFor={`vc-value-${index}`}>
                    <Input id={`vc-value-${index}`} type={rule.metric.startsWith("signup_") ? "date" : "text"} value={rule.value} onChange={event => updateRule("value", event.target.value)} />
                  </Field>}
                  <Button size="sm" variant="secondary" onClick={() => set("rules", form.rules.filter(item => item.id !== rule.id))}>Remove rule</Button>
                </fieldset>
              );
            })}
            <Button size="sm" variant="secondary" disabled={form.rules.length >= 20}
              onClick={() => set("rules", [...form.rules, { id: crypto.randomUUID(), metric: "verified", days: 7, minimum: 1, value: "" }])}>Add rule</Button>
            <Field label="Search students to exclude" htmlFor="vc-exclusions-search">
              <Input id="vc-exclusions-search" value={studentQuery} onChange={event => setStudentQuery(event.target.value)} />
            </Field>
            <Field label="Exclude a student" htmlFor="vc-exclusions">
              <Dropdown id="vc-exclusions" value="" options={students.filter(item => !form.exclusions.some(member => member._id === item._id))
                .map(item => ({ value: item._id, label: item.name, hint: item.rollNo }))}
                onChange={id => { const item = students.find(member => member._id === id); if (item) set("exclusions", [...form.exclusions, item]); }} />
            </Field>
            <div className="k-row">{form.exclusions.map(item => <Button size="sm" variant="secondary" key={item._id}
              onClick={() => set("exclusions", form.exclusions.filter(member => member._id !== item._id))}>{item.name} &times;</Button>)}</div>
          </section>
          {form.scope === "pass" && (
            <Field label="Completion bonus (Crew Points)" htmlFor="vc-bonus" hint="Optional. Awarded after every brand in the pass is used.">
              <Input id="vc-bonus" type="number" min={0} max={10000} value={form.completionPoints} onChange={event => set("completionPoints", event.target.value)} />
            </Field>
          )}
          <div className="rw-two">
            <Field label="Funded by" htmlFor="vc-payer">
              <Select id="vc-payer" value={form.payer} onChange={event => set("payer", event.target.value)}>
                <option value="brand">Brand</option><option value="tdc">tdc</option><option value="split">Split</option>
              </Select>
            </Field>
            <Field label="Estimated cost per redemption (PKR)" htmlFor="vc-funding-cost">
              <Input id="vc-funding-cost" type="number" min={0} value={form.costPerRedemption} onChange={event => set("costPerRedemption", event.target.value)} />
            </Field>
            {form.payer === "split" && <Field label="Brand share (%)" htmlFor="vc-funding-share">
              <Input id="vc-funding-share" type="number" min={1} max={99} value={form.brandPercent} onChange={event => set("brandPercent", event.target.value)} />
            </Field>}
          </div>
          <div className="rw-two">
            <Field label="One-per-student key" htmlFor="vc-exclusive-group" hint="Students get only one campaign with this key. Give the same key to campaigns a student should choose between.">
              <Input id="vc-exclusive-group" value={form.exclusiveGroup} maxLength={48} onChange={event => set("exclusiveGroup", event.target.value)} />
            </Field>
            <Field label="Priority for open campaigns" htmlFor="vc-priority" hint="A higher eligible priority in the same group takes precedence.">
              <Input id="vc-priority" type="number" min={0} max={1000} value={form.priority} onChange={event => set("priority", event.target.value)} />
            </Field>
          </div>
          <Checkbox label="Allow one gift transfer to an eligible student" checked={form.giftable} onChange={event => set("giftable", event.target.checked)} />
          <p className="k-hint">A recipient must verify the invited email and meet the campaign rules. Gifts do not earn referral credit.</p>
          </details>
          <StepCard n={5} title="approval & launch" id="vc-step-launch" done={true}>
            <Checkbox label="Require a second admin to approve" checked={form.internalApproval} onChange={event => set("internalApproval", event.target.checked)} />
            <p className="k-hint">Another admin reviews the campaign before any student can claim it.</p>
            <Checkbox label="Require approval from every participating brand" checked={form.brandApproval} onChange={event => set("brandApproval", event.target.checked)} />
            <p className="k-hint">Each brand in the voucher pool approves it in its own portal.</p>
            {!form.internalApproval && !form.brandApproval ? (
              <Checkbox label="Open for claiming now (no approvals needed)" checked={form.active} onChange={event => set("active", event.target.checked)} />
            ) : (
              <div className="k-note warn" role="note">Claiming opens once every approval is in. Until then students can't see or claim it.</div>
            )}
          </StepCard>
        </Modal>
      )}
      {eventQr && (
        <Modal open title="Student claim QR" onClose={() => setEventQr(null)}
          footer={<a className="k-btn" href={eventQr.url} download="voucher-event-qr.png">Download QR</a>}>
          <h3>{eventQr.title}</h3>
          <p>Display this at your event. Eligible students scan it in Rewards once the campaign is live.</p>
          <img src={eventQr.url} width={250} height={250} alt="QR code for students to unlock this campaign" />
        </Modal>
      )}
      {reportCampaign && (
        <Modal open title={`${reportCampaign.title} report`} onClose={() => setReportCampaign(null)}>
          <div className="rw-two">
            <Field label="From (PKT)" htmlFor="vc-report-from"><Input id="vc-report-from" type="date" value={range.from} onChange={event => setRange({ ...range, from: event.target.value })} /></Field>
            <Field label="To (PKT)" htmlFor="vc-report-to"><Input id="vc-report-to" type="date" value={range.to} onChange={event => setRange({ ...range, to: event.target.value })} /></Field>
          </div>
          <Button loading={busy} onClick={() => loadReport(reportCampaign, range)}>Apply dates</Button>
          {report && (
            <>
              <p>{report.from} to {report.to} &middot; {report.redemptions} brand redemptions</p>
              <p>{report.issued} issued &middot; {report.shown} first QR opens &middot; {report.expired} expired &middot; {report.revoked} revoked</p>
              <p>Estimated cost PKR {report.funding.projectedCost.toLocaleString()} &middot; Brand PKR {report.funding.brandShare.toLocaleString()} &middot; tdc PKR {report.funding.tdcShare.toLocaleString()}</p>
              {!!report.issueSources?.length && <section aria-label="Issuance sources">
                <h4>Issuance sources</h4>
                <ul>{report.issueSources.map(row => <li key={row.label}>{row.label.replaceAll("_", " ")} ? {row.count}</li>)}</ul>
              </section>}
              {report.context && <section aria-label="Campaign activity">
                <h4>Campaign activity</h4>
                {report.context.firstOpensFrom && <p>{report.context.firstOpens.toLocaleString()} app first opens during the campaign window across tdc.</p>}
                {report.context.comparisonLimited ? <p>Choose a shorter reporting period to compare recipient activity.</p>
                  : report.context.before && report.context.after ? (
                    <>
                      <p>{report.context.cohortSize} recipients with 30 days of follow-up.</p>
                      <table className="vr-history-table">
                        <thead><tr><th scope="col">Activity</th><th scope="col">30 days before</th><th scope="col">30 days after</th></tr></thead>
                        <tbody>
                          <tr><th scope="row">App opens</th><td>{report.context.before.appOpens}</td><td>{report.context.after.appOpens}</td></tr>
                          <tr><th scope="row">Credited verified referrals</th><td>{report.context.before.verifiedReferrals}</td><td>{report.context.after.verifiedReferrals}</td></tr>
                          <tr><th scope="row">Badges earned</th><td>{report.context.before.badgesEarned}</td><td>{report.context.after.badgesEarned}</td></tr>
                        </tbody>
                      </table>
                    </>
                  ) : <p>No recipients in this date range have 30 days of follow-up yet.</p>}
              </section>}
              <VoucherReportDetails report={report} />
            </>
          )}
        </Modal>
      )}
      {groupOpen && (
        <Modal open title={editingGroup ? "Edit voucher group" : "Create voucher group"} onClose={() => { setGroupOpen(false); setEditingGroup(null); }}
          footer={<Button onClick={saveGroup} loading={busy}>Save group</Button>}>
          <Field label="Group name" htmlFor="vg-name"><Input id="vg-name" value={group.name} maxLength={100} onChange={event => setGroupField("name", event.target.value)} /></Field>
          <Field label="Membership" htmlFor="vg-kind">
            <Select id="vg-kind" value={group.kind} disabled={!!editingGroup} onChange={event => setGroupField("kind", event.target.value)}>
              <option value="rule">Saved rules</option><option value="manual">Selected students</option><option value="upload">Email CSV</option>
            </Select>
          </Field>
          {group.kind === "manual" && (
            <>
              <Field label="Find students" htmlFor="vg-search">
                <Input id="vg-search" value={studentQuery} onChange={event => setStudentQuery(event.target.value)} />
              </Field>
              <Field label="Add a student" htmlFor="vg-students">
                <Dropdown id="vg-students" value="" options={students.filter(item => !group.students.some(member => member._id === item._id))
                  .map(item => ({ value: item._id, label: item.name, hint: item.rollNo }))}
                  onChange={id => { const item = students.find(member => member._id === id); if (item) setGroupField("students", [...group.students, item]); }} />
              </Field>
              <div className="k-row">{group.students.map(item => <Button size="sm" variant="secondary" key={item._id}
                onClick={() => setGroupField("students", group.students.filter(member => member._id !== item._id))} aria-label={`remove ${item.name}`}>{item.name} &times;</Button>)}</div>
            </>
          )}
          {group.kind === "upload" && (
            <>
              <Field label="Email CSV file" htmlFor="vg-file" hint="One email per row. Members become eligible when they verify their email.">
                <Input id="vg-file" type="file" accept=".csv,text/csv" onChange={async event => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  if (file.size > 150000) return toast("Upload a CSV under 150 KB.", "bad");
                  try { setGroupField("csv", await file.text()); } catch { toast("Could not read the CSV.", "bad"); }
                }} />
              </Field>
              <Field label="Email list" htmlFor="vg-emails" hint={editingGroup ? `Leave empty to keep the current ${Number(editingGroup.listed || 0).toLocaleString()} e-mails.` : undefined}><Textarea id="vg-emails" value={group.csv} onChange={event => setGroupField("csv", event.target.value)} /></Field>
            </>
          )}
          {group.kind === "rule" && (
            <>
              <Field label="Universities" htmlFor="vg-universities">
                <Dropdown id="vg-universities" multiple value={group.universities} onChange={value => setGroupField("universities", value)}
                  options={universities.map(item => ({ value: item._id, label: item.name }))} />
              </Field>
              <Field label="Cities" htmlFor="vg-cities">
                <Dropdown id="vg-cities" multiple value={group.cities} onChange={value => setGroupField("cities", value)}
                  options={cities.map(value => ({ value, label: value }))} />
              </Field>
              <Field label="Gender" htmlFor="vg-gender">
                <Select id="vg-gender" value={group.gender} onChange={event => setGroupField("gender", event.target.value)}>
                  <option value="">All</option><option value="Female">Female only</option><option value="Male">Male only</option>
                </Select>
              </Field>
            </>
          )}
        </Modal>
      )}
    </section>
  );
}
