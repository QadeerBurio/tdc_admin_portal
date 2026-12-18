// src/screens/CrewCredentials.js
// P2-5: certificates are made as PDFs on the server (name, role, university, dates, credential id, verify link + QR).
// Recommendation letters: for a student with the ambassador programme on, the server makes a draft; an admin writes /
// edits the text and approves it before it is issued (never generated). Revoking makes its verify page say "revoked".
// Older servers / students without the programme: issued at once, as before.
// feat/crew-admin-redesign: the portal kit's layout; the student is found by name / e-mail / roll no (no database id
// to paste); every change needs credentials.issue (as on the server).
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { crewApi } from '../services/api';
import { Modal, PageHeader, StatCard, Segmented, SearchInput, Table, Pill, Button, EmptyState, Field, Textarea, toast, confirmDialog } from '../portal/kit';
import { useAdminCan } from '../portal/adminAccess';
import { Person, LoadError, shortDate, errorText } from './crewShared';

const TYPES = [
  { id: 'certificate', label: 'Experience Certificate', hint: 'what they did with tdc, with dates' },
  { id: 'letter', label: "Majid's Letter", hint: 'a personal letter you write' },
  { id: 'recommendation', label: 'Recommendation', hint: 'a recommendation letter you write' },
  { id: 'founder_card', label: 'Founder Card', hint: 'for founder circle members' },
];
const LETTERS = ['letter', 'recommendation'];
const STATUS_TONE = { issued: 'green', draft: 'yellow', revoked: 'red' };
export const VERIFY_BASE = 'https://gettdc.pk/verify/';
const EMPTY_FORM = { student: null, type: 'certificate', note: '', letterText: '' };

// find a student by name, e-mail, roll no or id (GET /admin/crew/students)
function StudentPicker({ value, onChange, error }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState([]);
  const [state, setState] = useState('idle'); // idle | searching | done | failed
  const seq = useRef(0);
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setResults([]); setState('idle'); return undefined; }
    const n = ++seq.current;
    setState('searching');
    const t = setTimeout(() => {
      crewApi.searchStudents(term)
        .then((r) => { if (n === seq.current) { setResults(Array.isArray(r) ? r : []); setState('done'); } })
        .catch(() => { if (n === seq.current) { setResults([]); setState('failed'); } });
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  if (value) {
    return (
      <div className="crew-picked">
        <Person name={value.name} sub={[value.email, value.university].filter(Boolean).join(' · ')} />
        <Button size="sm" variant="ghost" onClick={() => onChange(null)}>change</Button>
      </div>
    );
  }
  return (
    <div className="crew-stack" style={{ gap: 8 }}>
      <SearchInput id="crew-cred-student" placeholder="type a name, email or roll no…" aria-label="find the student" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" autoFocus />
      {error && <span className="k-error">{error}</span>}
      {state === 'searching' && <span className="k-hint">searching…</span>}
      {state === 'failed' && <span className="k-error">the search didn't work. try again.</span>}
      {state === 'done' && results.length === 0 && <span className="k-hint">no student matches "{q.trim()}".</span>}
      {results.length > 0 && (
        <div className="crew-results" role="listbox" aria-label="students">
          {results.map((s) => (
            <button key={s._id} type="button" role="option" aria-selected="false" className="crew-result" onClick={() => onChange(s)}>
              <Person name={s.name} sub={[s.email, s.university].filter(Boolean).join(' · ')} />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export default function CrewCredentials() {
  const canIssue = useAdminCan()('credentials.issue'); // every change here needs credentials.issue (as on the server)
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('all');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState({});
  const [saving, setSaving] = useState(false);
  const [letter, setLetter] = useState(null); // { id, name, text } the draft letter being written
  const [busy, setBusy] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await crewApi.credentials();
      setItems(Array.isArray(data) ? data : []);
    } catch (e) { setError(errorText(e, 'the server did not answer.')); }
    finally { setLoading(false); }
  };

  useEffect(() => { load(); }, []);

  const counts = useMemo(() => ({
    all: items.length,
    issued: items.filter((c) => c.status === 'issued').length,
    draft: items.filter((c) => c.status === 'draft').length,
    revoked: items.filter((c) => c.status === 'revoked').length,
  }), [items]);

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    return items.filter((c) => (status === 'all' || c.status === status)
      && (!term || [c.user?.name, c.user?.email, TYPES.find((t) => t.id === c.type)?.label].some((v) => String(v || '').toLowerCase().includes(term))));
  }, [items, status, q]);

  const closeIssue = () => { if (!saving) { setOpen(false); setForm(EMPTY_FORM); setFormError({}); } };
  const issue = async () => {
    if (!form.student) { setFormError({ student: 'find and choose the student' }); return; }
    setSaving(true);
    setFormError({});
    try {
      const payload = { userId: form.student._id, type: form.type, note: form.note };
      if (LETTERS.includes(form.type) && form.letterText.trim()) payload.letterText = form.letterText.trim();
      const c = await crewApi.issueCredential(payload);
      toast(c?.status === 'draft' ? 'draft saved: write and approve the letter' : 'credential issued', 'ok');
      setOpen(false);
      setForm(EMPTY_FORM);
      load();
    } catch (e) { setFormError({ server: errorText(e, 'could not issue the credential') }); }
    finally { setSaving(false); }
  };

  const revoke = async (c) => {
    const ok = await confirmDialog(`revoke ${c.user?.name ? `${c.user.name}'s` : 'this'} ${(TYPES.find((t) => t.id === c.type)?.label || c.type).toLowerCase()}? its verify page will say "revoked". this can't be undone.`, { title: 'revoke credential?', confirmLabel: 'revoke' });
    if (!ok) return;
    try { await crewApi.revokeCredential(c._id); toast('credential revoked', 'ok'); load(); }
    catch (e) { toast(errorText(e, 'could not revoke the credential'), 'bad'); }
  };

  const saveLetter = async (andApprove) => {
    if (!letter || busy) return;
    if (andApprove && !(await confirmDialog('approve and issue this letter? it can no longer be edited.', { title: 'approve & issue?', confirmLabel: 'approve & issue', danger: false }))) return;
    setBusy(andApprove ? 'approve' : 'save');
    try {
      await crewApi.updateCredential(letter.id, { letterText: letter.text });
      if (andApprove) await crewApi.approveCredential(letter.id);
      toast(andApprove ? 'letter approved and issued' : 'draft saved', 'ok');
      setLetter(null);
      load();
    } catch (e) { toast(errorText(e, 'could not save the letter'), 'bad'); }
    finally { setBusy(''); }
  };

  const preview = async (id) => {
    try {
      const blob = await crewApi.credentialPdf(id);
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank', 'noopener');
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (e) { toast(e?.response?.status === 400 ? 'write the letter first.' : 'could not open the pdf.', 'bad'); }
  };

  const columns = [
    { key: 'who', label: 'student', render: (c) => <Person name={c.user?.name || c.userId} sub={c.user?.email} /> },
    { key: 'type', label: 'type', render: (c) => TYPES.find((t) => t.id === c.type)?.label || c.type },
    { key: 'status', label: 'status', render: (c) => (
      <div>
        <Pill tone={STATUS_TONE[c.status] || 'sand'} dot>{c.status}</Pill>
        {c.status === 'issued' && <div style={{ marginTop: 4, fontSize: 12.5 }}><a href={`${VERIFY_BASE}${c._id}`} target="_blank" rel="noreferrer">verify page</a></div>}
      </div>
    ) },
    { key: 'issued', label: 'issued', render: (c) => (c.status !== 'draft' && c.issuedAt ? shortDate(c.issuedAt) : '—') },
    { key: 'act', label: '', style: { textAlign: 'right' }, render: (c) => (
      <div className="crew-actions">
        {canIssue && c.status === 'draft' && LETTERS.includes(c.type) && (
          <Button size="sm" icon="edit" onClick={() => setLetter({ id: c._id, name: c.user?.name || '', text: c.letterText || '' })}>write letter</Button>
        )}
        {(c.status !== 'draft' || (c.letterText || '').trim()) && (
          <Button size="sm" variant="secondary" icon="file" onClick={() => preview(c._id)}>pdf</Button>
        )}
        {canIssue && c.status === 'issued' && (
          <Button size="sm" variant="ghost" onClick={() => revoke(c)}>revoke</Button>
        )}
      </div>
    ) },
  ];

  const isLetter = LETTERS.includes(form.type);

  return (
    <div className="crew-page">
      <PageHeader
        title="crew credentials"
        sub="certificates and letters for the crew, as PDFs with a public verify page. letters start as drafts you write and approve."
        actions={canIssue && <Button icon="plus" onClick={() => setOpen(true)}>issue credential</Button>}
      />

      {error ? <LoadError what="credentials" message={error} onRetry={load} /> : (
        <>
          <div className="k-stats">
            <StatCard label="credentials" value={counts.all} icon="award" tone="yellow" onClick={() => setStatus('all')} pressed={status === 'all'} />
            <StatCard label="issued" value={counts.issued} icon="check" tone="green" onClick={() => setStatus('issued')} pressed={status === 'issued'} />
            <StatCard label="drafts to write" value={counts.draft} icon="edit" tone="orange" onClick={() => setStatus('draft')} pressed={status === 'draft'} sub={counts.draft ? 'letters waiting for you' : ''} />
            <StatCard label="revoked" value={counts.revoked} icon="close" tone="red" onClick={() => setStatus('revoked')} pressed={status === 'revoked'} />
          </div>

          <div className="k-toolbar">
            <Segmented label="status" value={status} onChange={setStatus} options={[
              { value: 'all', label: 'all', count: counts.all },
              { value: 'issued', label: 'issued', count: counts.issued },
              { value: 'draft', label: 'drafts', count: counts.draft },
              { value: 'revoked', label: 'revoked', count: counts.revoked },
            ]} />
            <SearchInput className="k-grow" placeholder="search student or type…" aria-label="search credentials" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>

          <Table
            label="crew credentials"
            columns={columns}
            rows={rows}
            loading={loading}
            minWidth={820}
            empty={items.length === 0
              ? <EmptyState icon="award" title="no credentials issued yet." text="issue a certificate or a letter to a crew member." action={canIssue ? <Button icon="plus" onClick={() => setOpen(true)}>issue credential</Button> : null} />
              : <EmptyState icon="search" title="nothing matches" text="try another status or search." />}
          />
        </>
      )}

      {open && (
        <Modal
          onClose={closeIssue}
          title="Issue Credential"
          sub={isLetter ? 'for a student in the ambassador programme a letter starts as a draft: you approve it before it is issued.' : 'issued straight away, with a verify page.'}
          icon="award"
          tone="yellow"
          footer={<>
            <Button variant="secondary" onClick={closeIssue} disabled={saving}>cancel</Button>
            <Button onClick={issue} loading={saving}>issue</Button>
          </>}
        >
          <div className="crew-stack">
            {formError.server && <p className="crew-warn" role="alert">{formError.server}</p>}
            <Field label="student" htmlFor="crew-cred-student">
              <StudentPicker value={form.student} onChange={(s) => { setForm({ ...form, student: s }); setFormError({}); }} error={formError.student} />
            </Field>
            <div>
              <div className="k-label">type</div>
              <div className="crew-types" role="group" aria-label="credential type">
                {TYPES.map((t) => (
                  <button key={t.id} type="button" className="crew-type" aria-pressed={form.type === t.id} onClick={() => setForm({ ...form, type: t.id })}>
                    <b>{t.label}</b><span>{t.hint}</span>
                  </button>
                ))}
              </div>
            </div>
            {isLetter && (
              <Field label="letter text (optional now: you can write it on the draft)" htmlFor="crew-cred-letter" hint={`${form.letterText.length}/6000`}>
                <Textarea id="crew-cred-letter" rows={6} value={form.letterText} maxLength={6000} onChange={(e) => setForm({ ...form, letterText: e.target.value })} />
              </Field>
            )}
            <Field label="internal note" htmlFor="crew-cred-note" hint="only admins see it">
              <Textarea id="crew-cred-note" rows={3} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} />
            </Field>
          </div>
        </Modal>
      )}

      {letter && (
        <Modal
          onClose={() => (busy ? null : setLetter(null))}
          title={`Letter${letter.name ? ` for ${letter.name}` : ''}`}
          sub="printed as written, with the student's name, role, university, dates and a verify link + QR."
          icon="edit"
          tone="orange"
          size="lg"
          footer={<>
            <Button variant="secondary" onClick={() => setLetter(null)} disabled={!!busy}>cancel</Button>
            <Button variant="secondary" loading={busy === 'save'} disabled={!!busy} onClick={() => saveLetter(false)}>save draft</Button>
            <Button loading={busy === 'approve'} disabled={!!busy || !letter.text.trim()} onClick={() => saveLetter(true)}>approve & issue</Button>
          </>}
        >
          <Field label="Letter text" htmlFor="crew-letter-text" hint={`${letter.text.length}/6000`}>
            <Textarea id="crew-letter-text" rows={14} value={letter.text} maxLength={6000} onChange={(e) => setLetter({ ...letter, text: e.target.value })} />
          </Field>
        </Modal>
      )}
    </div>
  );
}
