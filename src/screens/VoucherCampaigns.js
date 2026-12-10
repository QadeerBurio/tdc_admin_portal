import React, { useEffect, useState } from "react";
import { engagementApi } from "../services/api";
import { Button, Checkbox, Dropdown, Field, Input, Modal, Select, Textarea, toast } from "../portal/kit";

const empty = { title: "", description: "", strategy: "fixed", pool: [], weights: {}, universities: [], groups: [],
  gender: "", startsAt: "", endsAt: "", issueLimit: "", active: false };
const emptyGroup = { name: "", kind: "rule", universities: [], cities: [], gender: "", students: [], csv: "" };
const dateValue = value => value ? `${value}:00+05:00` : undefined;

export default function VoucherCampaigns({ vouchers }) {
  const [campaigns, setCampaigns] = useState([]);
  const [universities, setUniversities] = useState([]);
  const [cities, setCities] = useState([]);
  const [groups, setGroups] = useState([]);
  const [groupOpen, setGroupOpen] = useState(false);
  const [group, setGroup] = useState(emptyGroup);
  const [studentQuery, setStudentQuery] = useState("");
  const [students, setStudents] = useState([]);
  const [form, setForm] = useState(empty);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState("");

  async function load() {
    try {
      const [campaignList, groupList] = await Promise.all([engagementApi.listVoucherCampaigns(), engagementApi.listVoucherGroups()]);
      setCampaigns(campaignList);
      setGroups(groupList);
      setLoadError("");
    } catch {
      setLoadError("Could not load voucher campaigns.");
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
    if (!groupOpen || group.kind !== "manual" || studentQuery.trim().length < 2) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      engagementApi.searchRewardStudents(studentQuery.trim(), controller.signal).then(result => {
        if (!controller.signal.aborted) setStudents(Array.isArray(result) ? result : result.students || []);
      }).catch(() => { if (!controller.signal.aborted) toast("Could not find students.", "bad"); });
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [groupOpen, group.kind, studentQuery]);

  const set = (key, value) => setForm(previous => ({ ...previous, [key]: value }));
  async function save() {
    if (busy) return;
    setBusy(true);
    try {
      await engagementApi.createVoucherCampaign({
        title: form.title, description: form.description, strategy: form.strategy, active: form.active,
        startsAt: dateValue(form.startsAt), endsAt: dateValue(form.endsAt),
        issueLimit: form.issueLimit === "" ? undefined : Number(form.issueLimit),
        groups: form.groups, audience: { universities: form.universities, genders: form.gender ? [form.gender] : [] },
        pool: form.pool.map(reward => ({ reward, weight: Number(form.weights[reward] || 1) })),
      });
      setOpen(false);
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
    } catch {
      toast("Could not change campaign status.", "bad");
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
      await engagementApi.createVoucherGroup({ name: group.name, kind: group.kind, csv: group.csv, audience });
      setGroupOpen(false);
      await load();
    } catch (error) {
      toast(error?.response?.data?.message || "Could not create the group.", "bad");
    } finally {
      setBusy(false);
    }
  }

  const voucherOptions = vouchers.map(item => ({
    value: item._id, label: item.title, hint: item.brands?.[0]?.brandName || item.brands?.[0]?.name,
  }));

  return (
    <section className="rw-audience" aria-labelledby="rw-campaigns">
      <div className="rw-audience-heading">
        <h3 id="rw-campaigns">Voucher campaigns</h3>
        <div className="k-row">
          <Button size="sm" variant="secondary" onClick={() => { setGroup(emptyGroup); setStudents([]); setStudentQuery(""); setGroupOpen(true); }}>Create group</Button>
          <Button size="sm" variant="secondary" onClick={() => { setForm(empty); setOpen(true); }}>Create campaign</Button>
        </div>
      </div>
      {!vouchers.length && <p className="k-hint">Create a Brand voucher and select “Use in campaign pools only” to make it available here.</p>}
      {loadError && <p role="alert">{loadError} <Button size="sm" variant="secondary" onClick={load}>Retry</Button></p>}
      {campaigns.map(item => (
        <div className="rw-brand-row k-row" key={item._id}>
          <strong>{item.title}</strong>
          <span>{item.issued} issued · {item.redeemed} redeemed</span>
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => toggle(item)}>{item.active ? "Pause" : "Activate"}</Button>
        </div>
      ))}
      {open && (
        <Modal open title="Create voucher campaign" onClose={() => setOpen(false)}
          footer={<Button onClick={save} loading={busy}>Save campaign</Button>}>
          <Field label="Campaign title" htmlFor="vc-title">
            <Input id="vc-title" value={form.title} maxLength={120} onChange={event => set("title", event.target.value)} />
          </Field>
          <Field label="Description" htmlFor="vc-description">
            <Textarea id="vc-description" value={form.description} maxLength={1000} onChange={event => set("description", event.target.value)} />
          </Field>
          <Field label="Voucher assignment" htmlFor="vc-strategy">
            <Select id="vc-strategy" value={form.strategy} onChange={event => setForm({ ...form, strategy: event.target.value, pool: [] })}>
              <option value="fixed">Fixed voucher</option>
              <option value="choose">Student chooses one</option>
              <option value="equal">Random, equal chance</option>
              <option value="weighted">Random, weighted</option>
              <option value="stock">Random, weighted by stock left</option>
            </Select>
          </Field>
          <Field label="Voucher pool" htmlFor="vc-pool">
            <Dropdown id="vc-pool" options={voucherOptions} multiple={form.strategy !== "fixed"}
              value={form.strategy === "fixed" ? form.pool[0] || "" : form.pool}
              onChange={value => set("pool", Array.isArray(value) ? value : value ? [value] : [])} />
          </Field>
          {form.strategy === "weighted" && form.pool.map((id, index) => (
            <Field key={id} label={`Weight for ${voucherOptions.find(option => option.value === id)?.label || "voucher"}`} htmlFor={`vc-weight-${index}`}>
              <Input id={`vc-weight-${index}`} type="number" min={1} max={1000} value={form.weights[id] ?? 1}
                onChange={event => set("weights", { ...form.weights, [id]: event.target.value })} />
            </Field>
          ))}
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
          <div className="rw-two">
            <Field label="Claim window opens (PKT)" htmlFor="vc-start">
              <Input id="vc-start" type="datetime-local" value={form.startsAt} onChange={event => set("startsAt", event.target.value)} />
            </Field>
            <Field label="Claim window closes (PKT)" htmlFor="vc-end">
              <Input id="vc-end" type="datetime-local" value={form.endsAt} onChange={event => set("endsAt", event.target.value)} />
            </Field>
          </div>
          <Field label="Total campaign issue limit" htmlFor="vc-limit">
            <Input id="vc-limit" type="number" min={1} value={form.issueLimit} onChange={event => set("issueLimit", event.target.value)} />
          </Field>
          <Checkbox label="Enable claiming" checked={form.active} onChange={event => set("active", event.target.checked)} />
        </Modal>
      )}
      {groupOpen && (
        <Modal open title="Create voucher group" onClose={() => setGroupOpen(false)}
          footer={<Button onClick={saveGroup} loading={busy}>Save group</Button>}>
          <Field label="Group name" htmlFor="vg-name"><Input id="vg-name" value={group.name} maxLength={100} onChange={event => setGroupField("name", event.target.value)} /></Field>
          <Field label="Membership" htmlFor="vg-kind">
            <Select id="vg-kind" value={group.kind} onChange={event => setGroupField("kind", event.target.value)}>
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
                onClick={() => setGroupField("students", group.students.filter(member => member._id !== item._id))}>{item.name} ?</Button>)}</div>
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
              <Field label="Email list" htmlFor="vg-emails"><Textarea id="vg-emails" value={group.csv} onChange={event => setGroupField("csv", event.target.value)} /></Field>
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
