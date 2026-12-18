// Ambassador.js — public campus ambassador application (/ambassador).
// Submitting sends the form to the server (POST /api/crew/web-applications): it is kept for the admin Crew Inbox and
// e-mailed to hr@gettdc.pk. If the server can't be reached, the old way still works: a pre-filled e-mail to HR
// (`submitApplication`), so no application is lost.
import React, { useEffect, useState } from "react";
import { WebNav, WebFooter, LINKS, pageTitle, IconTile, ICONS } from "../web/site";
import { crewPublicApi } from "../services/api";

const CITIES = ["Karachi", "Lahore", "Islamabad", "Other"];
const LEVELS = ["university", "college", "O/A levels"];

const PERKS = [
  { icon: ICONS.bulb, title: "founder mentorship", body: "work directly with the founders on how tdc grows on your campus." },
  { icon: ICONS.chat, title: "1-on-1 career counselling", body: "real sessions on your CV, internships and next steps." },
  { icon: ICONS.mail, title: "a referral letter", body: "for ambassadors who show up and get it done." },
  { icon: ICONS.star, title: "a shot at founder circle", body: "the top tier of the crew. 50 seats, hand-picked." },
];

const EMPTY = { name: "", email: "", phone: "", institute: "", level: "university", city: "Karachi", program: "", instagram: "", why: "" };
const FIELDS = ["name", "email", "phone", "institute", "why"];

function submitApplication(form) {
  const body = [
    "campus ambassador application",
    "",
    `name: ${form.name}`,
    `email: ${form.email}`,
    `phone: ${form.phone}`,
    `institute: ${form.institute} (${form.level})`,
    `city: ${form.city}`,
    `program / year: ${form.program || "-"}`,
    `instagram: ${form.instagram || "-"}`,
    "",
    "why me:",
    form.why,
  ].join("\n");
  const subject = `ambassador application: ${form.name}, ${form.institute}`;
  window.location.href = `mailto:${LINKS.hr}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export default function Ambassador() {
  const [form, setForm] = useState(EMPTY);
  const [touched, setTouched] = useState({});
  const [sent, setSent] = useState(false); // false | "saved" (the server has it) | "email" (the fallback: the mail app)
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const [trap, setTrap] = useState(""); // a hidden field: people never fill it, bots do (the server then keeps nothing)
  // P2: when the in-app programme is on for everyone (server GET /api/crew/config), students apply in the app; until
  // the server says so (or if it can't be reached) the form below works as before
  const [inApp, setInApp] = useState(false);

  useEffect(() => {
    document.title = pageTitle("campus ambassadors");
    window.scrollTo(0, 0);
    let live = true;
    crewPublicApi.config().then((c) => live && setInApp(c?.applyInApp === true)).catch(() => {});
    return () => { live = false; };
  }, []);

  const set = (e) => setForm({ ...form, [e.target.name]: e.target.value });
  const touch = (f) => setTouched((t) => ({ ...t, [f]: true }));

  const valid = {
    name: form.name.trim().length > 1,
    email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email),
    phone: /^0\d{10}$/.test(form.phone),
    institute: form.institute.trim().length > 1,
    why: form.why.trim().length >= 20,
  };
  const errors = {
    name: "your full name, please",
    email: "enter a valid email",
    phone: "11 digits, starting with 0",
    institute: "which university, college or school?",
    why: "a few lines, at least 20 characters",
  };
  const bad = (f) => touched[f] && !valid[f];
  const err = (f) => (bad(f) ? <span className="field-error">{errors[f]}</span> : null);

  const onSubmit = async (e) => {
    e.preventDefault();
    setTouched({ name: true, email: true, phone: true, institute: true, why: true });
    if (Object.values(valid).some((v) => !v) || sending) return;
    setSending(true);
    setSendError("");
    try {
      await crewPublicApi.apply({ ...form, website: trap });
      setSent("saved");
    } catch (err) {
      const status = err?.response?.status;
      const fields = err?.response?.data?.fields;
      if (status === 400 && Array.isArray(fields) && fields.length) {
        setTouched(Object.fromEntries(FIELDS.map((f) => [f, true])));
        setSendError("check the highlighted fields and send again.");
      } else if (status === 429) {
        setSendError("too many applications from this connection. try again in an hour, or email " + LINKS.hr + ".");
      } else {
        // the server can't be reached: the e-mail way, so the application still gets to HR
        submitApplication(form);
        setSent("email");
      }
    } finally {
      setSending(false);
    }
  };
  const startOver = () => { setForm(EMPTY); setTouched({}); setSent(false); setSendError(""); };

  return (
    <div className="tdcw">
      <WebNav />
      <main className="wrap" style={{ paddingTop: 64 }}>
        <div className="grid-2" style={{ gap: 56, alignItems: "start" }}>
          <div>
            <span className="chip"><span className="chip-dot" />now recruiting, 5 per campus</span>
            <h1 className="h-lg" style={{ marginTop: 20 }}>run tdc on your campus<span className="dot" aria-hidden="true">.</span></h1>
            <p className="lead" style={{ marginTop: 18, maxWidth: 480 }}>be the person your campus asks about tdc. bring the crew, run events with your societies, and grow with the founders.</p>
            <div className="grid" style={{ marginTop: 32, gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 220px), 1fr))", gap: 12 }}>
              {PERKS.map((p) => (
                <div className="card" key={p.title} style={{ padding: 20 }}>
                  <IconTile d={p.icon} />
                  <h2 className="card-h" style={{ fontSize: 18 }}>{p.title}</h2>
                  <p>{p.body}</p>
                </div>
              ))}
            </div>
            <p className="muted" style={{ marginTop: 20, fontSize: 14 }}>questions? <a href={`mailto:${LINKS.hr}`}>{LINKS.hr}</a></p>
          </div>

          {inApp ? (
            <div className="card" data-testid="apply-in-app" style={{ padding: 32, borderRadius: 28 }}>
              <h2 style={{ fontWeight: 800, fontSize: 26, letterSpacing: -0.6 }}>apply in the app<span className="dot" aria-hidden="true">.</span></h2>
              <p style={{ fontSize: 16 }}>get tdc, sign in with your student account and open <strong>the crew</strong> from the menu. your name and university are filled in for you, and you'll see your application's status there.</p>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 20 }}>
                <a className="btn btn-primary" href={LINKS.playStore} target="_blank" rel="noreferrer">get it on google play</a>
                <a className="btn btn-secondary" href={LINKS.appStore} target="_blank" rel="noreferrer">download on the app store</a>
              </div>
            </div>
          ) : sent === "saved" ? (
            <div className="card" data-testid="apply-saved" role="status" style={{ padding: 32, borderRadius: 28 }}>
              <h2 className="h-md">application sent<span className="dot" aria-hidden="true">.</span></h2>
              <p style={{ fontSize: 16 }}>thanks, {form.name.trim().split(/\s+/)[0]}. our team has your application and will get back to you at <strong>{form.email.trim()}</strong>.</p>
              <p style={{ fontSize: 15 }}>anything to add? email <a href={`mailto:${LINKS.hr}`} style={{ fontWeight: 700 }}>{LINKS.hr}</a>.</p>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 20 }}>
                <button type="button" className="btn btn-secondary" onClick={startOver}>send another</button>
              </div>
            </div>
          ) : sent ? (
            <div className="card" style={{ padding: 32, borderRadius: 28 }}>
              <h2 className="h-md">almost sorted<span className="dot" aria-hidden="true">.</span></h2>
              <p style={{ fontSize: 16 }}>your email app should have opened with your application filled in. hit send and we'll get back to you.</p>
              <p style={{ fontSize: 15 }}>nothing opened? email your details to <a href={`mailto:${LINKS.hr}`} style={{ fontWeight: 700 }}>{LINKS.hr}</a>.</p>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 20 }}>
                <button type="button" className="btn btn-primary" onClick={() => submitApplication(form)}>open the email again</button>
                <button type="button" className="btn btn-secondary" onClick={startOver}>start over</button>
              </div>
            </div>
          ) : (
            <form className="card" onSubmit={onSubmit} noValidate style={{ position: "relative", padding: 32, borderRadius: 28, display: "flex", flexDirection: "column", gap: 16 }}>
              <h2 style={{ fontWeight: 800, fontSize: 26, letterSpacing: -0.6 }}>apply now<span className="dot" aria-hidden="true">.</span></h2>

              <div className="field">
                <label htmlFor="a-name">full name</label>
                <input id="a-name" name="name" className={`input ${bad("name") ? "invalid" : ""}`} value={form.name} onChange={set} onBlur={() => touch("name")} autoComplete="name" />
                {err("name")}
              </div>
              <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 200px), 1fr))", gap: 16 }}>
                <div className="field">
                  <label htmlFor="a-email">email</label>
                  <input id="a-email" name="email" type="email" className={`input ${bad("email") ? "invalid" : ""}`} value={form.email} onChange={set} onBlur={() => touch("email")} autoComplete="email" />
                  {err("email")}
                </div>
                <div className="field">
                  <label htmlFor="a-phone">phone</label>
                  <input id="a-phone" name="phone" type="tel" inputMode="numeric" maxLength={11} placeholder="03XXXXXXXXX" className={`input ${bad("phone") ? "invalid" : ""}`} value={form.phone} onChange={set} onBlur={() => touch("phone")} autoComplete="tel" />
                  {err("phone")}
                </div>
              </div>
              <div className="field">
                <label htmlFor="a-inst">university, college or school</label>
                <input id="a-inst" name="institute" className={`input ${bad("institute") ? "invalid" : ""}`} value={form.institute} onChange={set} onBlur={() => touch("institute")} placeholder="e.g. IoBM" />
                {err("institute")}
              </div>
              <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 200px), 1fr))", gap: 16 }}>
                <div className="field">
                  <label htmlFor="a-level">studying at</label>
                  <select id="a-level" name="level" className="input" value={form.level} onChange={set}>
                    {LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="a-city">city</label>
                  <select id="a-city" name="city" className="input" value={form.city} onChange={set}>
                    {CITIES.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 200px), 1fr))", gap: 16 }}>
                <div className="field">
                  <label htmlFor="a-prog">program and year (optional)</label>
                  <input id="a-prog" name="program" className="input" value={form.program} onChange={set} placeholder="e.g. BBA, 2nd year" />
                </div>
                <div className="field">
                  <label htmlFor="a-ig">instagram (optional)</label>
                  <input id="a-ig" name="instagram" className="input" value={form.instagram} onChange={set} placeholder="@yourhandle" />
                </div>
              </div>
              <div className="field">
                <label htmlFor="a-why">why you? (societies, events, anything you've run)</label>
                <textarea id="a-why" name="why" className={`input ${bad("why") ? "invalid" : ""}`} value={form.why} onChange={set} onBlur={() => touch("why")} />
                {err("why")}
              </div>
              <div aria-hidden="true" style={{ position: "absolute", left: -10000, width: 1, height: 1, overflow: "hidden" }}>
                <label htmlFor="a-website">website</label>
                <input id="a-website" name="website" tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} />
              </div>
              {sendError && <p className="field-error" role="alert">{sendError}</p>}
              <button type="submit" className="btn btn-primary btn-block" disabled={sending}>{sending ? "sending..." : "send application"}</button>
              <p className="muted" style={{ fontSize: 13 }}>this goes straight to our team ({LINKS.hr}).</p>
            </form>
          )}
        </div>
      </main>
      <WebFooter />
    </div>
  );
}
