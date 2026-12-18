// src/screens/CrewPartners.js: the crew's ambassadors and influencers, with their points, referrals and verified
// invites. The portal kit's layout (feat/crew-admin-redesign): counts, search + university filter, one table, an add
// window. Changes need crew.manage (as on the server).
import React, { useEffect, useMemo, useState } from 'react';
import { crewApi } from '../services/api';
import { Modal, PageHeader, StatCard, SearchInput, Table, Pill, Button, EmptyState, Field, Input, Segmented, toast, confirmDialog } from '../portal/kit';
import { useAdminCan } from '../portal/adminAccess';
import AmbassadorPopupStats from '../portal/AmbassadorPopupStats'; // feat/ambassador-popup
import { Person, LoadError, Meter, errorText } from './crewShared';

const EMPTY_FORM = { email: '', type: 'ambassador', university: '', handle: '' };
const validEmail = (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v).trim());

export default function CrewPartners() {
  const canManage = useAdminCan()('crew.manage'); // P5a: changes need crew.manage (as on the server); crew.view only reads
  const [partners, setPartners] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [q, setQ] = useState('');
  const [type, setType] = useState('all');
  // P2: filter by university (name or id; older partners match by name), asked of the server
  const [uni, setUni] = useState('');
  const [applied, setApplied] = useState('');

  const load = async (university = applied) => {
    setLoading(true);
    setError('');
    try {
      const data = await crewApi.partners(university ? { university } : undefined);
      setPartners(Array.isArray(data) ? data : []);
    } catch (e) { setError(errorText(e, 'the server did not answer.')); }
    finally { setLoading(false); }
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps -- load once on mount, as before
  useEffect(() => { load(); }, []);

  const stats = useMemo(() => ({
    all: partners.length,
    ambassador: partners.filter((p) => p.partner?.type === 'ambassador').length,
    influencer: partners.filter((p) => p.partner?.type === 'influencer').length,
    verifiedMonth: partners.reduce((n, p) => n + (Number(p.stats?.verifiedThisMonth) || 0), 0),
  }), [partners]);

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    return partners.filter((p) => (type === 'all' || p.partner?.type === type)
      && (!term || [p.user?.name, p.user?.email, p.partner?.university, p.partner?.handle].some((v) => String(v || '').toLowerCase().includes(term))));
  }, [partners, q, type]);

  const closeAdd = () => { if (!saving) { setOpen(false); setForm(EMPTY_FORM); setFormError(''); } };
  const add = async (e) => {
    e?.preventDefault?.();
    if (!validEmail(form.email)) { setFormError('enter the e-mail of their tdc account'); return; }
    setSaving(true);
    setFormError('');
    try {
      const r = await crewApi.addPartner({ ...form, email: form.email.trim() });
      toast(`${r?.user?.name || 'partner'} added`, 'ok');
      setOpen(false);
      setForm(EMPTY_FORM);
      load();
    } catch (err) { setFormError(errorText(err, 'could not add the partner')); }
    finally { setSaving(false); }
  };

  const remove = async (p) => {
    const ok = await confirmDialog(`remove ${p.user?.name || 'this partner'} from the crew? their points and history stay.`, { title: 'remove partner?', confirmLabel: 'remove' });
    if (!ok) return;
    try { await crewApi.removePartner(p.user?._id); toast('partner removed', 'ok'); load(); }
    catch (err) { toast(errorText(err, 'could not remove the partner'), 'bad'); }
  };

  const columns = [
    { key: 'who', label: 'partner', render: (p) => <Person name={p.user?.name} sub={p.user?.email} /> },
    { key: 'type', label: 'type', render: (p) => <Pill tone={p.partner?.type === 'influencer' ? 'pink' : 'purple'}>{p.partner?.type || '–'}</Pill> },
    { key: 'uni', label: 'university / handle', render: (p) => <span className="crew-muted">{p.partner?.university || p.partner?.handle || '–'}</span> },
    { key: 'sorted', label: '% sorted', render: (p) => { const pct = p.stats?.sortedPercent ?? 0; return <Meter value={pct} label={`${pct}%`} tone={pct < 40 ? 'bad' : 'good'} />; } },
    { key: 'points', label: 'points', render: (p) => (p.points?.lifetime || 0).toLocaleString() },
    { key: 'refs', label: 'referrals', render: (p) => p.stats?.referralsCredited || 0 },
    { key: 'verified', label: <span title="friends who joined with their code and verified their e-mail (this month)">verified (month)</span>, render: (p) => (typeof p.stats?.verified === 'number' ? `${p.stats.verified} (${p.stats.verifiedThisMonth ?? 0})` : '—') },
    { key: 'act', label: '', style: { textAlign: 'right' }, render: (p) => canManage ? <Button size="sm" variant="ghost" icon="trash" onClick={() => remove(p)}>remove</Button> : null },
  ];

  return (
    <div className="crew-page">
      <PageHeader
        title="crew partners"
        sub="ambassadors and influencers: how much of their crew they've sorted, points, referrals and verified invites."
        actions={canManage && <Button icon="plus" onClick={() => setOpen(true)}>add partner</Button>}
      />

      {error ? <LoadError what="partners" message={error} onRetry={() => load()} /> : (
        <>
          <div className="k-stats">
            <StatCard label="partners" value={stats.all} icon="users" tone="yellow" sub={applied ? `at ${applied}` : 'all universities'} />
            <StatCard label="ambassadors" value={stats.ambassador} icon="grad" tone="purple" onClick={() => setType(type === 'ambassador' ? 'all' : 'ambassador')} pressed={type === 'ambassador'} />
            <StatCard label="influencers" value={stats.influencer} icon="megaphone" tone="pink" onClick={() => setType(type === 'influencer' ? 'all' : 'influencer')} pressed={type === 'influencer'} />
            <StatCard label="verified invites this month" value={stats.verifiedMonth} icon="check" tone="green" />
          </div>

          <AmbassadorPopupStats />

          <div className="k-toolbar">
            <Segmented label="type" value={type} onChange={setType} options={[
              { value: 'all', label: 'all', count: stats.all },
              { value: 'ambassador', label: 'ambassadors', count: stats.ambassador },
              { value: 'influencer', label: 'influencers', count: stats.influencer },
            ]} />
            <SearchInput className="k-grow" placeholder="search name, email…" aria-label="search partners" value={q} onChange={(e) => setQ(e.target.value)} />
            <form className="crew-filter" onSubmit={(e) => { e.preventDefault(); const v = uni.trim(); setApplied(v); load(v); }}>
              <label htmlFor="crew-uni-filter" className="k-label" style={{ margin: 0 }}>university</label>
              <Input id="crew-uni-filter" value={uni} onChange={(e) => setUni(e.target.value)} placeholder="e.g. NED University" />
              <Button type="submit" variant="secondary" size="sm" icon="filter">filter</Button>
              {applied && <Button variant="ghost" size="sm" onClick={() => { setUni(''); setApplied(''); load(''); }}>clear</Button>}
            </form>
          </div>

          <Table
            label="crew partners"
            columns={columns}
            rows={rows}
            loading={loading}
            minWidth={880}
            empty={partners.length === 0
              ? <EmptyState icon="users" title={applied ? `no partners at ${applied}` : 'no partners yet.'} text={canManage ? 'add an ambassador or influencer with the e-mail of their tdc account.' : 'partners added by the team show up here.'} action={canManage && !applied ? <Button icon="plus" onClick={() => setOpen(true)}>add partner</Button> : null} />
              : <EmptyState icon="search" title="nothing matches" text="try another search or type." />}
          />
        </>
      )}

      {open && (
        <Modal
          onClose={closeAdd}
          title="Add Partner"
          sub="they need a tdc account first."
          icon="users"
          tone="purple"
          footer={<>
            <Button variant="secondary" onClick={closeAdd} disabled={saving}>cancel</Button>
            <Button onClick={add} loading={saving}>add</Button>
          </>}
        >
          <form className="crew-stack" onSubmit={add} noValidate>
            <Field label="their account email" htmlFor="crew-partner-email" error={formError}>
              <Input id="crew-partner-email" type="email" autoComplete="off" value={form.email} invalid={!!formError} onChange={(e) => setForm({ ...form, email: e.target.value })} placeholder="name@university.edu.pk" autoFocus />
            </Field>
            <Field label="type">
              <Segmented label="partner type" value={form.type} onChange={(v) => setForm({ ...form, type: v })} options={[{ value: 'ambassador', label: 'ambassador' }, { value: 'influencer', label: 'influencer' }]} />
            </Field>
            {form.type === 'ambassador' ? (
              <Field label="university" htmlFor="crew-partner-uni" hint="shown on their hub and used by the university filter">
                <Input id="crew-partner-uni" value={form.university} onChange={(e) => setForm({ ...form, university: e.target.value })} placeholder="e.g. NED University" />
              </Field>
            ) : (
              <Field label="handle" htmlFor="crew-partner-handle">
                <Input id="crew-partner-handle" value={form.handle} onChange={(e) => setForm({ ...form, handle: e.target.value })} placeholder="@handle" />
              </Field>
            )}
            <button type="submit" hidden aria-hidden="true" tabIndex={-1} />
          </form>
        </Modal>
      )}
    </div>
  );
}

