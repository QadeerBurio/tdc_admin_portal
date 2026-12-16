// Suspended.js (feat/account-suspension): what a suspended brand, employer or organizer account sees instead of the
// portal. Until when (Karachi time) or "permanently", the reason in plain words, one appeal (then its status and our
// reply), sign out, delete the account, the privacy policy. Everything else in the portal answers 403 until the
// suspension ends; "check again" reloads it (the server lifts a suspension within a minute of its end).
import React, { useCallback, useContext, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";
import { Logo, LINKS } from "../web/site";
import { accountApi, clearSuspension, errorText, getSuspension, setSuspension, untilLine } from "../portal/suspension";

const ROLE_WORD = { brand: "brand", employee: "employer", organizer: "events", traveler: "travel" };

export default function Suspended() {
  const { user, logout } = useContext(AuthContext);
  const [info, setInfo] = useState(() => getSuspension());
  const [appeal, setAppeal] = useState(null);
  const [canAppeal, setCanAppeal] = useState(false);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    try {
      const s = await accountApi.suspension();
      if (!s?.suspended) { clearSuspension(); return; } // it has ended: the portal opens again
      setSuspension(s);
      setInfo(s);
      setAppeal(s.appeal || null);
      setCanAppeal(!!s.canAppeal);
    } catch {
      // offline or signed out: keep what we know
    } finally {
      setLoaded(true);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const send = async (e) => {
    e.preventDefault();
    setError("");
    const t = text.trim();
    if (t.length < 10) { setError("tell us why in at least 10 characters."); return; }
    setSending(true);
    try {
      const r = await accountApi.appeal(t);
      setAppeal(r.appeal);
      setCanAppeal(false);
      setText("");
    } catch (err) {
      setError(errorText(err, "your appeal couldn't be sent. please try again."));
    } finally {
      setSending(false);
    }
  };

  const who = ROLE_WORD[user?.role] || "partner";
  const until = untilLine(info);
  const permanent = until === "permanently";

  return (
    <div className="tdcw">
      <div className="center-shell">
        <header className="wrap row-between" style={{ width: "100%", paddingTop: 20, paddingBottom: 20 }}>
          <Logo />
          <button type="button" className="btn btn-secondary btn-sm" style={{ borderWidth: 1, borderColor: "#ECE7DB" }} onClick={logout}>sign out</button>
        </header>

        <main>
          <section className="auth-card" aria-labelledby="susp-title" data-testid="suspended-screen">
            <div>
              <h1 id="susp-title" style={{ fontWeight: 800, fontSize: 30, letterSpacing: -1 }}>your account is suspended<span className="dot" aria-hidden="true">.</span></h1>
              <p className="muted" style={{ marginTop: 8, fontSize: 15 }}>
                your tdc {who} account is suspended <b data-testid="suspended-until">{until}</b>.
                {permanent ? "" : " it opens again on its own after that."}
              </p>
            </div>

            {info?.reason ? (
              <div className="alert alert-info" role="note">
                <b>why:</b> {info.reason}.
              </div>
            ) : null}

            <p className="muted" style={{ fontSize: 14.5 }}>
              while it's suspended, your {who === "brand" ? "offers and Surprise Boxes are" : who === "employer" ? "jobs are" : "listings are"} hidden from students and the portal is closed. nothing is deleted.
            </p>

            {appeal ? (
              <div className={`alert ${appeal.status === "kept" ? "alert-error" : "alert-info"}`} role="status" data-testid="appeal-status">
                {appeal.status === "open" && <><b>your appeal is waiting for review.</b> we'll reply by e-mail.</>}
                {appeal.status === "kept" && <><b>we reviewed your appeal.</b> the suspension stays.{appeal.reply ? <span style={{ display: "block", marginTop: 6 }}>{appeal.reply}</span> : null}</>}
                {appeal.status === "lifted" && <><b>your appeal was accepted.</b> <button type="button" className="link-btn" onClick={load}>check again</button></>}
              </div>
            ) : null}

            {loaded && canAppeal && !appeal ? (
              <form onSubmit={send} noValidate style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div className="field">
                  <label htmlFor="appeal-text">appeal</label>
                  <textarea id="appeal-text" className="input" maxLength={1000} value={text} onChange={(e) => { setText(e.target.value); setError(""); }}
                    placeholder="tell us what happened and why the suspension should be lifted." />
                </div>
                {error && <div className="alert alert-error" role="alert">{error}</div>}
                <button className="btn btn-primary btn-block" type="submit" disabled={sending}>
                  {sending ? (<><span className="spinner" aria-hidden="true" /> sending</>) : "send appeal"}
                </button>
                <p className="muted" style={{ fontSize: 13 }}>you can send one appeal. we read every one.</p>
              </form>
            ) : null}

            <div className="row-between" style={{ flexWrap: "wrap", gap: 10 }}>
              <button type="button" className="btn btn-secondary btn-sm" onClick={load}>check again</button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={logout}>sign out</button>
            </div>
            <p className="muted" style={{ fontSize: 13.5 }}>
              you can still <Link to="/delete-account#web" style={{ fontWeight: 700 }}>delete your account</Link> and read our <Link to="/privacy" style={{ fontWeight: 700 }}>privacy policy</Link>.
            </p>
          </section>
        </main>

        <footer style={{ padding: "0 24px 28px", textAlign: "center", fontSize: 13.5 }} className="muted help-foot">
          questions? <a href={`mailto:${LINKS.hello}`} style={{ color: "#6B675E" }}>{LINKS.hello}</a>
        </footer>
      </div>
    </div>
  );
}
