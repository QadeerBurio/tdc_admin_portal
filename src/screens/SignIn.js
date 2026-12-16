// SignIn.js — partner log in (brands, employers, events, admin, travel). Same login logic as before, new tdc design.
// A "portal type" dropdown (brand, employer, events; /login?portal=events picks events) changes the heading. Brand,
// employer, admin and travel accounts go where they always did. Events (the dropdown or an Events account): an active
// member opens /event-creator, a pending one sees the application status there, anyone else "Apply for Events access".
import React, { useState, useContext, useEffect } from "react";
import axios from "axios";
import { useNavigate, Link } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";
import { Logo, LINKS, pageTitle } from "../web/site";
import { API_ORIGIN } from "../config/api";
import { deviceId } from "../portal/adminAccess";
import { setSuspension, clearSuspension } from "../portal/suspension"; // feat/account-suspension
import { eventsPortalOpen } from "./eventCreator/ecApi";

const HEADINGS = {
  brand: "log in to your brand portal.",
  employee: "log in to your employer portal.",
  events: "log in to your events portal.",
  "": "log in to your brand or employer portal.",
};
const portalFromLink = () => {
  try { const p = new URLSearchParams(window.location.search).get("portal"); return { brand: "brand", employer: "employee", employee: "employee", events: "events" }[p] || ""; } catch { return ""; }
};
export default function SignIn() {
  const { setUser, setToken } = useContext(AuthContext);
  const navigate = useNavigate();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [portal, setPortal] = useState(portalFromLink);
  const [eventsOpen, setEventsOpen] = useState(false);
  // Phase A: an admin from a new device enters an e-mailed code; why the last admin session ended
  const [codeStep, setCodeStep] = useState(null); // { sessionId, email }
  const [code, setCode] = useState("");
  const [notice] = useState(() => { try { const r = sessionStorage.getItem("tdc.signoutReason"); sessionStorage.removeItem("tdc.signoutReason"); return r || ""; } catch { return ""; } });

  const validateEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

  useEffect(() => {
    document.title = pageTitle("partner log in");
  }, []);
  useEffect(() => {
    let live = true;
    eventsPortalOpen().then((on) => { if (live) setEventsOpen(on); });
    return () => { live = false; };
  }, []);

  const handleLogin = async (e) => {
    e.preventDefault();
    setError("");

    if (!email || !password) {
      setError("please fill in your email and password.");
      return;
    }

    if (!validateEmail(email)) {
      setError("please enter a valid email address.");
      return;
    }

    try {
      setLoading(true);

      const res = await axios.post(
        `${API_ORIGIN}/api/auth/login`,
        { email, password, deviceId: deviceId() }
      );

      if (res.data?.requiresAdminCode) {
        setCodeStep({ sessionId: res.data.sessionId, email: res.data.email, message: res.data.message });
        return;
      }
      finishLogin(res.data);
    } catch (err) {
      setError(err.response?.data?.message || "login failed. please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleCode = async (e) => {
    e.preventDefault();
    setError("");
    try {
      setLoading(true);
      const res = await axios.post(`${API_ORIGIN}/api/auth/admin/verify-code`, { sessionId: codeStep.sessionId, code, deviceId: deviceId() });
      finishLogin(res.data);
    } catch (err) {
      setError(err.response?.data?.message || "that code didn't work. try again.");
    } finally {
      setLoading(false);
    }
  };

  const finishLogin = (data) => {
    const { token, user } = data;

    const allowedRoles = ["brand", "admin", "employee", "traveler", "organizer"];

    if (!allowedRoles.includes(user.role)) {
      setError("this login is for brand and employer partners. students, please use the tdc app.");
      return;
    }

    axios.defaults.headers.common["Authorization"] = `Bearer ${token}`;
    // feat/account-suspension: a suspended brand / employer signs in to the suspended screen
    if (data.suspension && user.role !== "admin") setSuspension(data.suspension);
    else clearSuspension();
    setToken(token);
    setUser(user);

    if (user.role === "admin") navigate("/admin");
    // Events: the portal checks the membership (active → dashboard, pending → status, none → apply)
    else if (user.role === "organizer" || (portal === "events" && ["brand", "employee"].includes(user.role))) navigate("/event-creator");
    else if (user.role === "brand") navigate("/discount");
    else if (user.role === "employee") navigate("/employee-dashboard");
    else if (user.role === "traveler") navigate("/traveler-dashboard");
    else navigate("/home");
  };

  return (
    <div className="tdcw">
      <div className="center-shell">
        <header className="wrap row-between" style={{ width: "100%", paddingTop: 20, paddingBottom: 20 }}>
          <Logo />
          <Link to="/signup" className="btn btn-secondary btn-sm" style={{ borderWidth: 1, borderColor: "#ECE7DB" }}>become a partner</Link>
        </header>

        <main>
          {codeStep ? (
          <form className="auth-card" onSubmit={handleCode} noValidate>
            <div style={{ textAlign: "center" }}>
              <h1 style={{ fontWeight: 800, fontSize: 30, letterSpacing: -1 }}>check your e-mail<span className="dot" aria-hidden="true">.</span></h1>
              <p className="muted" style={{ marginTop: 8, fontSize: 15 }}>{codeStep.message || "we e-mailed you a 6-digit code."} it went to {codeStep.email}.</p>
            </div>
            {error && <div className="alert alert-error" role="alert">{error}</div>}
            <div className="field">
              <label htmlFor="admin-code">sign-in code</label>
              <input id="admin-code" className="input" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={(e) => { setCode(e.target.value.replace(/[^0-9]/g, "")); setError(""); }} required />
            </div>
            <button className="btn btn-primary btn-block" type="submit" disabled={loading || code.length !== 6}>{loading ? "checking" : "sign in"}</button>
            <button type="button" className="link-btn" onClick={() => { setCodeStep(null); setCode(""); }}>back</button>
          </form>
          ) : (
          <form className="auth-card" onSubmit={handleLogin} noValidate>
            <div style={{ textAlign: "center" }}>
              <h1 style={{ fontWeight: 800, fontSize: 36, letterSpacing: -1 }}>welcome back<span className="dot" aria-hidden="true">.</span></h1>
              <p className="muted" style={{ marginTop: 8, fontSize: 15 }}>{HEADINGS[portal] || HEADINGS[""]}</p>
            </div>

            <div className="field">
              <label htmlFor="portalType">portal type</label>
              <select id="portalType" className="input" value={portal} onChange={(e) => { setPortal(e.target.value); setError(""); }}>
                <option value="">choose a portal…</option>
                <option value="brand">Brand</option>
                <option value="employee">Employer</option>
                {(eventsOpen || portal === "events") && <option value="events">Events</option>}
              </select>
            </div>

            {notice && !error && <div className="alert" role="status">{notice}</div>}
            {error && <div className="alert alert-error" role="alert">{error}</div>}

            <div className="field">
              <label htmlFor="email">email</label>
              <input
                id="email"
                className="input"
                type="email"
                name="email"
                placeholder="you@yourbrand.com"
                value={email}
                onChange={(e) => { setEmail(e.target.value); setError(""); }}
                autoComplete="email"
                required
              />
            </div>

            <div className="field">
              <label htmlFor="password">password</label>
              <div className="pw-wrap">
                <input
                  id="password"
                  className="input"
                  type={showPassword ? "text" : "password"}
                  name="password"
                  placeholder="your password"
                  value={password}
                  onChange={(e) => { setPassword(e.target.value); setError(""); }}
                  autoComplete="current-password"
                  required
                />
                <button
                  type="button"
                  className="pw-toggle"
                  onClick={() => setShowPassword(!showPassword)}
                  aria-label={showPassword ? "hide password" : "show password"}
                >
                  {showPassword ? "hide" : "show"}
                </button>
              </div>
            </div>

            <div className="row-between">
              <label className="check">
                <input type="checkbox" />
                remember me
              </label>
              <button type="button" className="link-btn" onClick={() => navigate("/forgot-password")}>
                forgot password?
              </button>
            </div>

            <button className="btn btn-primary btn-block" type="submit" disabled={loading}>
              {loading ? (<><span className="spinner" aria-hidden="true" /> logging in</>) : "log in"}
            </button>

            <p className="muted" style={{ textAlign: "center", fontSize: 15 }}>
              new here? <Link to={portal === "events" ? "/signup?portal=events" : "/signup"} style={{ fontWeight: 700 }}>create a partner account</Link>
            </p>

            <div className="alert alert-info">
              student? tdc lives in the app. <a href={LINKS.getApp} className="tap-link" style={{ fontWeight: 700 }}>get it here</a>
            </div>
          </form>
          )}
        </main>

        <footer style={{ padding: "0 24px 28px", textAlign: "center", fontSize: 13.5 }} className="muted help-foot">
          need help? <a href={`mailto:${LINKS.hello}`} style={{ color: "#6B675E" }}>{LINKS.hello}</a>
        </footer>
      </div>
    </div>
  );
}
