// gettdc.pk/delete-account (feat/delete-account): Google Play's "account deletion" and "data deletion" links
// (the data one is the same page with #data). Public: no sign-in, every router has the route, Vercel serves the SPA.
//   - delete in the app: the real steps (app: Social/SettingItem.js, the settings screen opened from the profile tab)
//   - delete without the app: e-mail → 6-digit code → the code + "delete my account" → deleted on the server with the
//     same steps as the app's delete (server: routes/auth.routes.js /delete-account/request-code and /confirm)
//   - what is deleted and what is kept, from the server's services/accountDeletion.js; keep both in step with it
import React, { useEffect, useState } from "react";
import { WebNav, WebFooter, PageHero, usePage, LINKS } from "../../web/site";
import { API_BASE } from "../../config/api";

const TITLE = "Delete your tdc account";
export const PHRASE = "delete my account";

async function post(path, body) {
  let res;
  try {
    // plain fetch, no sign-in header: this page works signed out
    res = await fetch(`${API_BASE}/auth/delete-account/${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    return { ok: false, message: "Network error. Check your connection and try again." };
  }
  let data = {};
  try { data = await res.json(); } catch {}
  return { ok: res.ok && data.success !== false, status: res.status, message: data.message || (res.ok ? "" : "Something went wrong. Please try again.") };
}

export function DeleteForm() {
  const [step, setStep] = useState("email"); // email → code → done
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  const requestCode = async (e) => {
    e.preventDefault();
    setError("");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setError("Enter the email address of your tdc account.");
    setBusy(true);
    const r = await post("request-code", { email: email.trim() });
    setBusy(false);
    if (!r.ok) return setError(r.message);
    setInfo(r.message);
    setCode("");
    setStep("code");
  };

  const confirmDelete = async (e) => {
    e.preventDefault();
    setError("");
    if (!/^\d{6}$/.test(code.replace(/\s/g, ""))) return setError("Enter the 6-digit code from the email.");
    if (confirm.trim().toLowerCase() !== PHRASE) return setError(`Type "${PHRASE}" to confirm.`);
    setBusy(true);
    const r = await post("confirm", { email: email.trim(), code: code.replace(/\s/g, ""), confirmText: confirm });
    setBusy(false);
    if (!r.ok) return setError(r.message);
    setStep("done");
  };

  if (step === "done") {
    return <div className="alert alert-success" role="status">Your tdc account has been deleted. We've sent a confirmation to {email.trim()}.</div>;
  }
  return <form className="card" style={{ display: "flex", flexDirection: "column", gap: 16, maxWidth: 520 }} onSubmit={step === "email" ? requestCode : confirmDelete} noValidate>
    {error && <div className="alert alert-error" role="alert">{error}</div>}
    {step === "code" && info && !error && <div className="alert alert-info" role="status">{info}</div>}
    <div className="field">
      <label htmlFor="del-email">email of your tdc account</label>
      <input id="del-email" className="input" type="email" autoComplete="email" inputMode="email" value={email} disabled={busy || step === "code"} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
    </div>
    {step === "email" ? (
      <button type="submit" className="btn btn-primary btn-block" disabled={busy}>{busy ? "sending code" : "send me a code"}</button>
    ) : (<>
      <div className="field">
        <label htmlFor="del-code">6-digit code from the email</label>
        <input id="del-code" className="input" type="text" inputMode="numeric" autoComplete="one-time-code" maxLength={7} value={code} disabled={busy} onChange={(e) => setCode(e.target.value)} placeholder="123456" />
      </div>
      <div className="field">
        <label htmlFor="del-confirm">type "{PHRASE}" to confirm</label>
        <input id="del-confirm" className="input" type="text" autoComplete="off" autoCapitalize="none" value={confirm} disabled={busy} onChange={(e) => setConfirm(e.target.value)} placeholder={PHRASE} />
      </div>
      <button type="submit" className="btn btn-primary btn-block" disabled={busy}>{busy ? "deleting" : "delete my account permanently"}</button>
      <button type="button" className="btn btn-secondary btn-block" disabled={busy} onClick={() => { setStep("email"); setError(""); setInfo(""); setConfirm(""); }}>use a different email or get a new code</button>
    </>)}
    <p className="muted" style={{ fontSize: 14 }}>Deleting your account can't be undone. The code works for 10 minutes. You can ask for a code 5 times an hour.</p>
  </form>;
}

const ul = { paddingLeft: 22, display: "flex", flexDirection: "column", gap: 6, marginTop: 8 };
const h2 = { marginTop: 40, scrollMarginTop: 90 };

export default function DeleteAccount() {
  usePage(TITLE, "How to delete your tdc account and your data: in the app, or on this page without the app. What we delete and what we keep.");
  // a link to #data (Google Play's data deletion link) or another section: go there once the page has drawn
  useEffect(() => {
    const id = window.location.hash.replace("#", "");
    if (!id) return;
    const el = document.getElementById(id);
    if (el && el.scrollIntoView) el.scrollIntoView();
  }, []);
  const help = LINKS.privacy;
  return <div className="tdcw">
    <WebNav />
    <main>
      <PageHero title={TITLE} mark="" lead="tdc (The Deft Crew) is the student app by MSB Group. You can delete your tdc account and its data in the app or on this page, without the app. This works for every tdc account: students, brands, employers and event organizers." />
      <section className="wrap section" style={{ maxWidth: 820 }}>
        <nav aria-label="on this page">
          <ul style={ul}>
            <li><a href="#app">Delete in the app</a></li>
            <li><a href="#web">Delete without the app</a></li>
            <li><a href="#deleted">What we delete</a></li>
            <li><a href="#kept">What we keep and for how long</a></li>
            <li><a href="#data">Delete some data without deleting your account</a></li>
            <li><a href="#help">Help</a></li>
          </ul>
        </nav>

        <h2 id="app" style={h2}>Delete in the app</h2>
        <ol style={ul}>
          <li>Open the tdc app and sign in.</li>
          <li>Go to the <b>profile</b> tab and tap <b>settings</b>.</li>
          <li>Tap <b>delete account</b>, then <b>continue</b>, then <b>still delete</b>.</li>
          <li>Type <b>{PHRASE}</b> and tap <b>delete permanently</b>.</li>
        </ol>
        <p className="muted" style={{ fontSize: 15 }}>In older versions of the app, <b>delete account</b> is under <b>settings</b> → <b>log out</b>.</p>
        <p>Your account is deleted straight away and you're signed out. A suspended or banned account can be deleted too. Brand, employer and event organizer accounts that use the partner portal can use the form below.</p>

        <h2 id="web" style={h2}>Delete without the app</h2>
        <p>Enter the email address of your tdc account. We'll email you a 6-digit code. Enter the code, type <b>{PHRASE}</b>, and your account is deleted straight away, the same way as in the app. If no tdc account uses the email, no code is sent.</p>
        <div style={{ marginTop: 16 }}><DeleteForm /></div>

        <h2 id="deleted" style={h2}>What we delete</h2>
        <p>When you delete your account, we delete:</p>
        <ul style={ul}>
          <li>Your account and profile: name, email, phone number, university, photos, student ID card pictures and other documents you uploaded, and your app sign-in and push notification tokens.</li>
          <li>Your posts, confessions and stories, your comments, likes and poll votes on other people's posts and confessions, and the confessions you follow.</li>
          <li>Your chats: every one-to-one conversation you're in, with all its messages, photos and voice notes (for both people).</li>
          <li>Your connections, connection requests and blocks.</li>
          <li>Your marketplace and skill-swap listings, with their inquiries, offers and matches.</li>
          <li>Your notifications.</li>
          <li>Your resumes and uploaded CV files, your professional profile, your job applications, saved jobs, invites to apply, Resume Studio drafts and versions, and your career ratings.</li>
          <li>Your scholarship and admission applications.</li>
          <li>Your points and points history, badges and streak, saved items, credentials, ambassador and partner applications, and the clicks on your invite link.</li>
          <li>Your unused discount codes and unused reward codes, and the offers you claimed but didn't use.</li>
          <li>Your registrations for upcoming events (your seat is freed), and the events you created (the people registered are told they're cancelled).</li>
          <li>Your chats with the tdc AI assistant.</li>
          <li>For brand accounts: your offers and their images, promo codes, branches, campaigns, rewards (students' unused reward codes are cancelled and their points refunded) and your connected online store.</li>
        </ul>
        <p id="partners"><b>Employer and event organizer accounts</b>, as well as everything above:</p>
        <ul style={ul}>
          <li>For employers: your job posts are taken down for good (your contact details on them are removed), your company details and company verification with its documents, your hiring access and plan requests, and the ratings you gave or got. Interviews still to come are cancelled and open job offers withdrawn; the students involved, and students with an open application, are told.</li>
          <li>For event organizers: your upcoming events are cancelled first and everyone registered is told (for a paid event, the people who paid are owed a refund, as with any cancelled event). Then your workspace, its drafts, its team and its invites, and your verification documents are deleted; your team is told. Your place in other organizers' teams is removed.</li>
        </ul>

        <h2 id="kept" style={h2}>What we keep and for how long</h2>
        <p>Some records stay so that other people's totals and history stay right. They are no longer linked to you: your id is replaced with a random one that leads nowhere, and your name and contact details are removed.</p>
        <ul style={ul}>
          <li><b>Discounts you used at brands</b> (bill amount, amount saved, date), <b>used discount and reward codes</b>, and <b>bookings</b> (your name, email and phone are removed): kept without your name, so the brand's sales totals stay right. Kept with no time limit.</li>
          <li><b>Past event registrations</b> (your name, contact details, answers and payment reference are removed): kept without your name for the organizer's attendance numbers. Kept with no time limit.</li>
          <li><b>Payment proofs for paid events</b> (the receipt picture you uploaded): deleted 180 days after the event ends.</li>
          <li><b>App activity records</b> (which screens and features were used, for our statistics): kept without your name and deleted automatically 400 days after they were made.</li>
          <li><b>Job application history</b> seen by employers (the steps of each application, interview and offer times; notes, messages and meeting links are removed): kept without your name for the employer's hiring counts. Kept with no time limit.</li>
          <li><b>Reports</b> you made or that were made about you: kept without your name for safety and abuse prevention; open reports about you are closed. Kept with no time limit.</li>
          <li><b>Safety checks</b> on posts and comments (what our automatic checks decided): deleted automatically 90 days after the check.</li>
          <li><b>For brand accounts</b>: your sales totals and each redemption (with the student, without your brand): kept for students' savings history and our totals. Kept with no time limit.</li>
          <li><b>If your account was suspended or banned</b>: a scrambled (hashed) copy of your email address and phone number, which can't be turned back into them, so they can't be used to sign up again. For a suspension, kept until it would have ended; for a ban, kept with no time limit.</li>
          <li><b>For employers</b>: students' applications, interviews and offers stay in their own history (the job title and company name stay; you're removed). <b>Hiring fee records</b> (amounts and dates, no name): kept for 6 years for tax records, then deleted.</li>
          <li><b>For event organizers</b>: past events and their tickets stay for the people who went, and a cancelled event stays so people can see it was cancelled. Open refunds and disputes on paid events stay until they're settled. <b>Your acceptance of the organizer agreement</b> (version, date and workspace name, no name): kept for 6 years as proof of the terms, then deleted. The workspace activity log (what was submitted, approved or published and when, no names or contact details): your entries, and those of the workspaces you owned, are kept for 2 years, then deleted.</li>
          <li><b>Event organizer verification documents</b> (the letter or ID card you uploaded to apply): deleted 90 days after your application is decided, or 180 days after you uploaded them if it's never decided.</li>
          <li><b>Copies in our server logs and backups, and with the services we use for app measurement and crash reports (Meta and Sentry)</b>: removed when they expire under our normal cycle.</li>
          <li><b>A record of the deletion</b> itself (the deleted account's id, its type, the time, and how many items were deleted; no name or email; if a tdc admin deleted the account, the reason they gave): kept with no time limit, so we can show the deletion was done.</li>
        </ul>

        <h2 id="data" style={h2}>Delete some data without deleting your account</h2>
        <p>You can delete these yourself in the tdc app, any time:</p>
        <ul style={ul}>
          <li><b>A post</b>: open your profile in the social section and tap the delete button on the post.</li>
          <li><b>A comment</b>: tap <b>delete</b> under your comment (replies to it are deleted too).</li>
          <li><b>A confession</b>: tap <b>⋯</b> on your confession, then <b>delete</b>.</li>
          <li><b>A message</b>: in the chat, press and hold your message, then tap <b>delete message</b>.</li>
          <li><b>A whole chat</b>: in the chat, open the options and tap <b>clear chat</b>.</li>
          <li><b>A resume</b>: in your resumes, tap the delete button on the resume. In Resume Studio, tap <b>delete</b> on a version.</li>
          <li><b>Notifications</b>: delete one, or clear them all, in your notifications.</li>
          <li><b>Saved items</b>: tap the save button again on anything you saved.</li>
          <li><b>Event registrations</b>: cancel your registration on the event.</li>
          <li><b>Ad measurement</b>: in <b>settings</b>, under <b>privacy</b>, turn off <b>ad measurement (Meta)</b> or <b>ads with your details</b>.</li>
        </ul>
        <p>For anything else, email us and we'll delete it for you.</p>

        <h2 id="help" style={h2}>Help</h2>
        <p>Questions about deleting your account or your data, or can't get the code? Email <a href={`mailto:${help}`}>{help}</a> from the email address of your tdc account.</p>
      </section>
    </main>
    <WebFooter />
  </div>;
}
