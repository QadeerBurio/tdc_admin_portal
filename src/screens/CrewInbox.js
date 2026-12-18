// src/screens/CrewInbox.js: everything in the crew waiting for a decision, oldest first. In-app ambassador
// applications, the website form's applications (no account) and partner posts / campus moments. The portal kit's
// layout (feat/crew-admin-redesign): counts on top, a filter and a search, one table, a review window.
import React, { useEffect, useMemo, useState } from 'react';
import { crewApi } from '../services/api';
import { Modal, PageHeader, StatCard, Segmented, SearchInput, Table, Pill, Button, EmptyState, Facts, Field, Textarea, toast } from '../portal/kit';
import { useAdminCan } from '../portal/adminAccess';
import { Person, LoadError, ago, daysSince, shortDate, errorText } from './crewShared';

// what each row is: in the table (pill) and the filter
const KIND = {
  application: { label: 'in-app', tone: 'purple', filter: 'app' },
  web_application: { label: 'website', tone: 'sky', filter: 'web' },
  post: { label: 'post', tone: 'orange', filter: 'posts' },
  moment: { label: 'moment', tone: 'pink', filter: 'posts' },
};
const kindOf = (r) => (r.kind === 'post' && r.postKind === 'moment' ? 'moment' : r.kind);
const OVERDUE_DAYS = 2;

export default function CrewInbox() {
  const canManage = useAdminCan()('crew.manage'); // P5a: changes need crew.manage (as on the server); crew.view only reads
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [selected, setSelected] = useState(null);
  const [note, setNote] = useState(''); // P2: a note to the student with the decision (shown in the app); website: internal
  const [busy, setBusy] = useState('');
  const pick = (r) => { setNote(''); setSelected(r); };
  const isWeb = selected?.kind === 'web_application'; // the website form (no account): decision + internal note only

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await crewApi.inbox();
      setItems(Array.isArray(data) ? data : []);
    } catch (e) { setError(errorText(e, 'the server did not answer.')); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const counts = useMemo(() => {
    const c = { all: items.length, app: 0, web: 0, posts: 0, overdue: 0 };
    for (const r of items) {
      c[KIND[kindOf(r)]?.filter || 'posts'] += 1;
      if (daysSince(r.appliedAt || r.createdAt) >= OVERDUE_DAYS) c.overdue += 1;
    }
    return c;
  }, [items]);

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    return items.filter((r) => {
      if (filter !== 'all' && KIND[kindOf(r)]?.filter !== filter) return false;
      if (!term) return true;
      return [r.user?.name, r.user?.email, r.name, r.email, r.university, r.institute, r.handle, r.caption, r.why, r.summary]
        .some((v) => String(v || '').toLowerCase().includes(term));
    });
  }, [items, filter, q]);

  const decide = async (status) => {
    if (!selected || busy) return;
    setBusy(status);
    try {
      if (selected.kind === 'post') {
        await (status === 'approved' ? crewApi.reviewPost(selected._id, 'approved', 'posted') : crewApi.reviewPost(selected._id, 'rejected'));
      } else if (selected.kind === 'web_application') {
        await crewApi.reviewWebApplication(selected._id, status, note.trim());
      } else {
        await crewApi.reviewApplication(selected._id, status, note.trim());
      }
      toast(status === 'approved' ? 'approved' : 'rejected', status === 'approved' ? 'ok' : undefined);
      setSelected(null);
      load();
    } catch (e) { toast(errorText(e, 'could not save the decision'), 'bad'); }
    finally { setBusy(''); }
  };

  const columns = [
    { key: 'type', label: 'type', render: (r) => { const k = KIND[kindOf(r)] || { label: r.kind, tone: 'sand' }; return <Pill tone={k.tone}>{k.label}</Pill>; } },
    { key: 'from', label: 'from', render: (r) => <Person name={r.user?.name || r.name} sub={r.kind === 'web_application' ? `${r.institute || ''}${r.city ? `, ${r.city}` : ''}` : r.university || r.user?.email} /> },
    { key: 'what', label: 'details', render: (r) => <div className="crew-snippet">{r.caption || r.why || r.url || r.summary}</div> },
    { key: 'when', label: 'received', render: (r) => {
      const d = r.appliedAt || r.createdAt;
      const late = daysSince(d) >= OVERDUE_DAYS;
      return <div><div>{ago(d)}</div>{late && <Pill tone="red" title={`waiting ${OVERDUE_DAYS} days or more`}>waiting</Pill>}</div>;
    } },
    { key: 'act', label: '', style: { textAlign: 'right' }, render: (r) => canManage ? <Button size="sm" variant="secondary" onClick={(e) => { e.stopPropagation(); pick(r); }}>review</Button> : null },
  ];

  const title = selected ? (selected.kind === 'post' ? (selected.postKind === 'moment' ? 'Review Campus Moment' : 'Review Post') : isWeb ? 'Review Website Application' : 'Review Application') : '';

  return (
    <div className="crew-page">
      <PageHeader
        title="crew inbox"
        sub="ambassador applications (from the app and the website) and partner posts waiting for a decision, oldest first."
        actions={<Button variant="secondary" icon="refresh" onClick={load} loading={loading && items.length > 0}>refresh</Button>}
      />

      {error ? <LoadError what="the inbox" message={error} onRetry={load} /> : (
        <>
          <div className="k-stats">
            <StatCard label="waiting" value={counts.all} icon="bell" tone="yellow" sub={counts.overdue ? `${counts.overdue} for ${OVERDUE_DAYS}+ days` : 'all fresh'} onClick={() => setFilter('all')} pressed={filter === 'all'} />
            <StatCard label="in-app applications" value={counts.app} icon="user" tone="purple" onClick={() => setFilter('app')} pressed={filter === 'app'} />
            <StatCard label="website applications" value={counts.web} icon="globe" tone="sky" onClick={() => setFilter('web')} pressed={filter === 'web'} />
            <StatCard label="posts & moments" value={counts.posts} icon="image" tone="orange" onClick={() => setFilter('posts')} pressed={filter === 'posts'} />
          </div>

          <div className="k-toolbar">
            <Segmented label="show" value={filter} onChange={setFilter} options={[
              { value: 'all', label: 'all', count: counts.all },
              { value: 'app', label: 'in-app', count: counts.app },
              { value: 'web', label: 'website', count: counts.web },
              { value: 'posts', label: 'posts', count: counts.posts },
            ]} />
            <SearchInput className="k-grow" placeholder="search name, email, university…" aria-label="search the inbox" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>

          <Table
            label="crew inbox"
            columns={columns}
            rows={rows}
            loading={loading && items.length === 0}
            onRowClick={canManage ? pick : undefined}
            minWidth={760}
            empty={items.length === 0
              ? <EmptyState icon="check" tone="green" title="inbox is empty." text="nothing is waiting for a decision. new applications and posts show up here." />
              : <EmptyState icon="search" title="nothing matches" text="try another filter or search." action={<Button variant="secondary" onClick={() => { setFilter('all'); setQ(''); }}>show everything</Button>} />}
          />
        </>
      )}

      {selected && (
        <Modal
          onClose={() => (busy ? null : setSelected(null))}
          title={title}
          sub={`received ${ago(selected.appliedAt || selected.createdAt)}`}
          icon={isWeb ? 'globe' : selected.kind === 'post' ? 'image' : 'user'}
          tone={KIND[kindOf(selected)]?.tone || 'sand'}
          footer={<>
            <Button variant="danger" onClick={() => decide('rejected')} loading={busy === 'rejected'} disabled={!!busy}>reject</Button>
            <Button onClick={() => decide('approved')} loading={busy === 'approved'} disabled={!!busy}>approve</Button>
          </>}
        >
          <div className="crew-stack">
            {isWeb ? (
              <>
                <p className="crew-note">sent from the website form (no tdc account). approve or reject records your decision here; answer the applicant by email{selected.hrEmailSent ? ' (a copy is in the HR mailbox: reply to it)' : ''}.</p>
                {!selected.hrEmailSent && <p className="crew-warn">the copy to the HR mailbox didn't go out: reply from here.</p>}
                <Facts rows={[
                  ['name', selected.name],
                  ['email', <a href={`mailto:${selected.email}`}>{selected.email}</a>],
                  ['phone', selected.phone ? <a href={`tel:${selected.phone}`}>{selected.phone}</a> : ''],
                  ['institute', `${selected.institute || ''}${selected.level ? ` (${selected.level})` : ''}`],
                  ['city', selected.city],
                  ['program / year', selected.program],
                  ['instagram', selected.instagram],
                  ['sent', `${shortDate(selected.appliedAt || selected.createdAt)}${selected.submissions > 1 ? ` (sent ${selected.submissions} times)` : ''}`],
                ]} />
                <div><div className="k-label">why them</div><p className="crew-quote">{selected.why}</p></div>
              </>
            ) : selected.kind === 'post' ? (
              <>
                <Person name={selected.user?.name} sub={selected.user?.email} />
                {selected.postKind === 'moment' && !!selected.imageUrl && (
                  <a href={selected.imageUrl} target="_blank" rel="noreferrer"><img src={selected.imageUrl} alt={selected.caption || 'campus moment'} className="crew-moment" /></a>
                )}
                {selected.postKind === 'moment' && !!selected.caption && <p className="crew-quote">{selected.caption}</p>}
                <Facts rows={[
                  ...(selected.platform ? [['platform', selected.platform]] : []),
                  ...(selected.url ? [['link', <a href={selected.url} target="_blank" rel="noreferrer">{selected.url}</a>]] : []),
                  ...(selected.postKind !== 'moment' ? [['summary', selected.summary]] : []),
                ]} />
              </>
            ) : (
              <>
                <Person name={selected.user?.name} sub={selected.user?.email} />
                <Facts rows={[
                  ['university', selected.university],
                  ['handle', selected.handle],
                  ['sent from', selected.source ? `${selected.source === 'app' ? 'the app' : selected.source}${selected.appliedAt ? `, ${shortDate(selected.appliedAt)}` : ''}` : ''],
                  ...(selected.groups?.length ? [['campus groups', selected.groups.join(', ')]] : []),
                ]} />
                {selected.whyChips?.length > 0 && (
                  <div><div className="k-label">why</div><div className="crew-chips">{selected.whyChips.map((c) => <Pill key={c} tone="purple">{c}</Pill>)}</div></div>
                )}
                {(selected.why || selected.summary) && <div><div className="k-label">message</div><p className="crew-quote">{selected.why || selected.summary}</p></div>}
              </>
            )}
            {selected.kind !== 'post' && (
              <Field
                label={isWeb ? 'internal note (optional, only admins see it)' : 'note to the student (optional, shown in the app)'}
                htmlFor="crew-review-note"
                hint={`${note.length}/500`}
              >
                <Textarea id="crew-review-note" maxLength={500} rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder={isWeb ? 'e.g. called, interview on monday' : 'e.g. tell us more about your campus groups'} />
              </Field>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
