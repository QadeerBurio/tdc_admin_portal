// eventCreator/Agreement.js — the Organizer Agreement before a workspace's paid events (server:
// services/events/organizerAgreement.js). In the editor's price card once a price is set:
//   not published   "Organizer agreement not published yet": paid events can't be submitted
//   accepted        which version, and when
//   not accepted    the owner reads the text, ticks the box and accepts "on behalf of <workspace>"; managers are told
//                   the owner must accept
import React, { useState } from "react";
import { Button, Checkbox, Modal, toast } from "../../portal/kit";
import * as ec from "./ecApi";

export default function AgreementPanel({ wid, status, owner, workspaceName, onAccepted }) {
  const [open, setOpen] = useState(false);
  const [doc, setDoc] = useState(null);
  const [ticked, setTicked] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!status) return null;
  if (!status.published) return <p role="note" style={{ fontSize: 14 }}><b>Organizer agreement not published yet.</b> paid events can't be submitted until tdc publishes it; you can still prepare this draft.</p>;
  if (status.accepted) return <p role="note" style={{ fontSize: 14 }}>organizer agreement {status.version} accepted{status.acceptedAt ? ` on ${ec.karachi(status.acceptedAt)}` : ""}.</p>;
  if (!owner) return <p role="note" style={{ fontSize: 14 }}>the workspace owner must accept the organizer agreement before a paid event can be submitted.</p>;

  const show = async () => {
    setOpen(true);
    setTicked(false);
    try { setDoc(await ec.agreement(wid)); } catch (e) { toast(ec.errorText(e), "error"); setOpen(false); }
  };
  const accept = async () => {
    setBusy(true);
    try {
      const r = await ec.acceptAgreement(wid, doc.version);
      toast("organizer agreement accepted");
      setOpen(false);
      onAccepted && onAccepted(r?.agreement);
    } catch (e) { toast(ec.errorText(e), "error"); } finally { setBusy(false); }
  };
  const name = doc?.workspace || workspaceName || "this workspace";
  return (
    <div role="note" style={{ fontSize: 14, margin: "8px 0" }}>
      <p style={{ margin: "0 0 8px" }}>before your first paid event can be submitted, accept the organizer agreement for {workspaceName || "this workspace"}.</p>
      <Button size="sm" variant="secondary" onClick={show}>read and accept the organizer agreement</Button>
      {open && (
        <Modal title="organizer agreement" sub={doc ? `version ${doc.version}` : "loading…"} size="lg" onClose={() => setOpen(false)}
          footer={<><Button variant="secondary" onClick={() => setOpen(false)}>not now</Button><Button loading={busy} disabled={!doc || !ticked} onClick={accept}>{`I accept on behalf of ${name}`}</Button></>}>
          {doc && (
            <>
              <div aria-label="organizer agreement text" tabIndex={0} style={{ whiteSpace: "pre-wrap", maxHeight: "50vh", overflowY: "auto", border: "1px solid var(--line)", borderRadius: 12, padding: 12, fontSize: 14, lineHeight: 1.5 }}>{doc.text}</div>
              <Checkbox label={`I have read the organizer agreement and I'm authorised to accept it for ${name}`} checked={ticked} onChange={(e) => setTicked(e.target.checked)} />
            </>
          )}
        </Modal>
      )}
    </div>
  );
}
