// src/screens/CrewCampaigns.js: brand campaigns run through a crew partner (their followers get a welcome perk at the
// brand). The portal kit's layout (feat/crew-admin-redesign): counts, a status filter, one table, a create window that
// picks the brand and the partner from lists (no ids to paste) and checks the perk, cap and dates before sending.
import React, { useEffect, useMemo, useState } from 'react';
import { crewApi } from '../services/api';
import { Modal, PageHeader, StatCard, Segmented, SearchInput, Table, Pill, Button, EmptyState, Field, Input, DateInput, Dropdown, toast, confirmDialog } from '../portal/kit';
import { useAdminCan } from '../portal/adminAccess';
import { LoadError, Meter, shortDate, errorText } from './crewShared';

const STATUS_TONE = { live: 'green', ended: 'sand', draft: 'sky' };
const today = () => new Date().toISOString().slice(0, 10);
const plusDays = (d, n) => { const t = new Date(d); t.setDate(t.getDate() + n); return t.toISOString().slice(0, 10); };
const EMPTY_FORM = () => ({ name: '', brandId: '', partnerId: '', followerPercent: 15, startsAt: today(), endsAt: plusDays(today(), 30), cap: '' });

function check(form) {
  const e = {};
  if (!form.name.trim()) e.name = 'give the campaign a name';
  if (!form.brandId) e.brandId = 'choose the brand';
  if (!form.partnerId) e.partnerId = 'choose the partner';
  const pct = Number(form.followerPercent);
  if (!Number.isFinite(pct) || pct < 1 || pct > 100) e.followerPercent = '1 to 100';
  if (form.cap !== '' && (!Number.isInteger(Number(form.cap)) || Number(form.cap) < 1)) e.cap = 'a whole number, or empty';
  if (form.startsAt && form.endsAt && form.endsAt <= form.startsAt) e.endsAt = 'must be after the start';
  return e;
}

export default function CrewCampaigns() {
  const canManage = useAdminCan()('crew.manage'); // P5a: changes need crew.manage (as on the server); crew.view only reads
  const [campaigns, setCampaigns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('all');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [options, setOptions] = useState({ brands: [], partners: [], loading: false, error: '' });

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await crewApi.campaigns();
      setCampaigns(Array.isArray(data) ? data : []);
    } catch (e) { setError(errorText(e, 'the server did not answer.')); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  // the brand and partner lists, when the create window opens
  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    setOptions((o) => ({ ...o, loading: true, error: '' }));
    Promise.all([crewApi.brands(), crewApi.partners()])
      .then(([b, p]) => live && setOptions({
        brands: (Array.isArray(b) ? b : []).map((x) => ({ value: String(x._id), label: x.name || x.brandName || 'brand', hint: [x.category, x.city].filter(Boolean).join(' · ') })),
        partners: (Array.isArray(p) ? p : []).filter((x) => x.user?._id).map((x) => ({ value: String(x.user._id), label: x.user.name || x.user.email || 'partner', hint: [x.partner?.type, x.partner?.university || x.partner?.handle].filter(Boolean).join(' · ') })),
        loading: false, error: '',
      }))
      .catch((e) => live && setOptions({ brands: [], partners: [], loading: false, error: errorText(e, 'could not load the brands and partners') }));
    return () => { live = false; };
  }, [open]);

  const counts = useMemo(() => ({
    all: campaigns.length,
    live: campaigns.filter((c) => c.status === 'live').length,
    ended: campaigns.filter((c) => c.status === 'ended').length,
    followers: campaigns.reduce((n, c) => n + (Number(c.stats?.followersJoined) || 0), 0),
  }), [campaigns]);

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    return campaigns.filter((c) => (status === 'all' || c.status === status)
      && (!term || [c.name, c.brand?.brandName, c.brand?.name, c.partner?.name].some((v) => String(v || '').toLowerCase().includes(term))));
  }, [campaigns, status, q]);

  const set = (k, v) => { setForm((f) => ({ ...f, [k]: v })); setErrors((e) => ({ ...e, [k]: undefined, server: undefined })); };
  const closeCreate = () => { if (!saving) { setOpen(false); setForm(EMPTY_FORM()); setErrors({}); } };

  const create = async () => {
    const e = check(form);
    setErrors(e);
    if (Object.keys(e).length) return;
    setSaving(true);
    try {
      await crewApi.createCampaign({
        ...form,
        name: form.name.trim(),
        followerPercent: Number(form.followerPercent),
        cap: form.cap ? Number(form.cap) : null,
      });
      toast('campaign created', 'ok');
      setOpen(false);
      setForm(EMPTY_FORM());
      load();
    } catch (err) { setErrors({ server: errorText(err, 'could not create the campaign') }); }
    finally { setSaving(false); }
  };

  const end = async (c) => {
    const ok = await confirmDialog(`end "${c.name}" now? followers can't join it any more.`, { title: 'end campaign?', confirmLabel: 'end campaign' });
    if (!ok) return;
    try { await crewApi.endCampaign(c._id); toast('campaign ended', 'ok'); load(); }
    catch (err) { toast(errorText(err, 'could not end the campaign'), 'bad'); }
  };

  const columns = [
    { key: 'name', label: 'campaign', render: (c) => <div><div className="crew-person-name">{c.name}</div><div className="crew-muted">{c.startsAt ? `${shortDate(c.startsAt)} – ${shortDate(c.endsAt)}` : ''}</div></div> },
    { key: 'brand', label: 'brand', render: (c) => c.brand?.brandName || c.brand?.name || '—' },
    { key: 'partner', label: 'partner', render: (c) => c.partner?.name || '—' },
    { key: 'perk', label: 'perk', render: (c) => <Pill tone="yellow">+{c.followerPercent}%</Pill> },
    { key: 'status', label: 'status', render: (c) => {
      const pastEnd = c.status === 'live' && c.endsAt && new Date(c.endsAt) < new Date();
      return <div className="k-row" style={{ gap: 6 }}><Pill tone={STATUS_TONE[c.status] || 'sand'} dot>{c.status}</Pill>{pastEnd && <Pill tone="red" title="the end date has passed">past end date</Pill>}</div>;
    } },
    { key: 'followers', label: 'followers', render: (c) => {
      const n = c.stats?.followersJoined || 0;
      return c.cap ? <Meter value={n} max={c.cap} label={`${n} / ${c.cap}`} tone={n >= c.cap ? 'bad' : undefined} /> : <span className="crew-person-name">{n}</span>;
    } },
    { key: 'act', label: '', style: { textAlign: 'right' }, render: (c) => (c.status === 'live' && canManage ? <Button size="sm" variant="ghost" onClick={() => end(c)}>end</Button> : null) },
  ];

  return (
    <div className="crew-page">
      <PageHeader
        title="crew campaigns"
        sub="a brand's welcome perk for a partner's followers: who runs it, how big the perk is, and how many followers joined."
        actions={canManage && <Button icon="plus" onClick={() => setOpen(true)}>new campaign</Button>}
      />

      {error ? <LoadError what="campaigns" message={error} onRetry={load} /> : (
        <>
          <div className="k-stats">
            <StatCard label="campaigns" value={counts.all} icon="megaphone" tone="yellow" onClick={() => setStatus('all')} pressed={status === 'all'} />
            <StatCard label="live" value={counts.live} icon="spark" tone="green" onClick={() => setStatus('live')} pressed={status === 'live'} />
            <StatCard label="ended" value={counts.ended} icon="clock" tone="sand" onClick={() => setStatus('ended')} pressed={status === 'ended'} />
            <StatCard label="followers joined" value={counts.followers} icon="users" tone="purple" />
          </div>

          <div className="k-toolbar">
            <Segmented label="status" value={status} onChange={setStatus} options={[
              { value: 'all', label: 'all', count: counts.all },
              { value: 'live', label: 'live', count: counts.live },
              { value: 'ended', label: 'ended', count: counts.ended },
            ]} />
            <SearchInput className="k-grow" placeholder="search campaign, brand, partner…" aria-label="search campaigns" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>

          <Table
            label="crew campaigns"
            columns={columns}
            rows={rows}
            loading={loading}
            minWidth={860}
            empty={campaigns.length === 0
              ? <EmptyState icon="megaphone" title="no campaigns yet." text="a campaign gives a partner's followers a welcome perk at a brand." action={canManage ? <Button icon="plus" onClick={() => setOpen(true)}>new campaign</Button> : null} />
              : <EmptyState icon="search" title="nothing matches" text="try another status or search." />}
          />
        </>
      )}

      {open && (
        <Modal
          onClose={closeCreate}
          title="Create Campaign"
          sub="it goes live straight away."
          icon="megaphone"
          tone="yellow"
          footer={<>
            <Button variant="secondary" onClick={closeCreate} disabled={saving}>cancel</Button>
            <Button onClick={create} loading={saving}>create</Button>
          </>}
        >
          <div className="crew-stack">
            {errors.server && <p className="crew-warn" role="alert">{errors.server}</p>}
            {options.error && <p className="crew-warn" role="alert">{options.error}</p>}
            <Field label="campaign name" htmlFor="crew-camp-name" error={errors.name}>
              <Input id="crew-camp-name" value={form.name} invalid={!!errors.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. winter fair at NED" autoFocus />
            </Field>
            <div className="crew-grid-2">
              <Field label="brand" htmlFor="crew-camp-brand" error={errors.brandId}>
                <Dropdown id="crew-camp-brand" options={options.brands} value={form.brandId} onChange={(v) => set('brandId', v)} placeholder={options.loading ? 'loading…' : 'choose a brand'} disabled={options.loading} emptyText="no approved brands" />
              </Field>
              <Field label="partner" htmlFor="crew-camp-partner" error={errors.partnerId}>
                <Dropdown id="crew-camp-partner" options={options.partners} value={form.partnerId} onChange={(v) => set('partnerId', v)} placeholder={options.loading ? 'loading…' : 'choose a partner'} disabled={options.loading} emptyText="no partners yet" />
              </Field>
            </div>
            <div className="crew-grid-2">
              <Field label="followers' perk (%)" htmlFor="crew-camp-pct" error={errors.followerPercent} hint="off their first visit">
                <Input id="crew-camp-pct" type="number" min={1} max={100} value={form.followerPercent} invalid={!!errors.followerPercent} onChange={(e) => set('followerPercent', e.target.value)} />
              </Field>
              <Field label="cap (optional)" htmlFor="crew-camp-cap" error={errors.cap} hint="empty = no cap">
                <Input id="crew-camp-cap" type="number" min={1} value={form.cap} invalid={!!errors.cap} onChange={(e) => set('cap', e.target.value)} placeholder="no cap" />
              </Field>
            </div>
            <div className="crew-grid-2">
              <Field label="starts" htmlFor="crew-camp-start">
                <DateInput id="crew-camp-start" value={form.startsAt} onChange={(e) => set('startsAt', e.target.value)} />
              </Field>
              <Field label="ends" htmlFor="crew-camp-end" error={errors.endsAt}>
                <DateInput id="crew-camp-end" value={form.endsAt} min={form.startsAt || undefined} onChange={(e) => set('endsAt', e.target.value)} />
              </Field>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
