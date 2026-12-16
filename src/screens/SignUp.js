// SignUp.js — partner sign up. A "portal type" dropdown: brand, employer or events (Event Creator, shown while the
// eventCreatorV1 flag is on). Switching changes the heading, the side panel and the fields at once; only the chosen
// portal's fields are sent. Brand and employer: same validation, payload and auto-login as before. Events: POST
// /api/organizer/apply, log in, upload the letter / ID card if chosen, then the Events portal (application status).
import React, { useState, useContext, useEffect, useMemo, useRef } from "react";
import axios from "axios";
import { useNavigate, Link } from "react-router-dom";
import { AuthContext } from "../context/AuthContext";
import { Logo, pageTitle, IconTile, ICONS } from "../web/site";
import { API_ORIGIN } from "../config/api";
import OrganizerFields, { EMPTY_ORGANIZER, organizerErrors, organizerBody } from "./eventCreator/OrganizerFields";
import { eventsPortalOpen, applyNew, uploadDocumentWithToken } from "./eventCreator/ecApi";
import { signupEvent } from "../web/metaPixel"; // Meta Pixel: only after "accept", the portal kind only

const PAKISTAN_CITIES = [
  "Karachi", "Lahore", "Faisalabad", "Rawalpindi", "Gujranwala",
  "Peshawar", "Multan", "Hyderabad", "Islamabad", "Quetta",
  "Bahawalpur", "Sargodha", "Sialkot", "Sukkur", "Larkana",
  "Chiniot", "Sheikhupura", "Rahim Yar Khan", "Jhang", "Dera Ghazi Khan",
];

const API = `${API_ORIGIN}/api`;

const SIGNUP_CONTENT = {
  general: {
    title: "partner with tdc",
    heading: "your next chapter starts here",
    subtitle: "choose brand or employer, then add your account details.",
    steps: [
      { title: "Choose your partnership", icon: ICONS.userPlus },
      { title: "Add your business details", icon: ICONS.building },
      { title: "Manage everything in your portal", icon: ICONS.chart },
    ],
    chips: ["Brands", "Employers", "One partner portal"],
    emailPlaceholder: "you@example.com",
  },
  brand: {
    title: "partner with tdc",
    heading: "bring students to your brand",
    subtitle: "create your brand account, then set up your student offer.",
    steps: [
      { title: "Create your brand account", icon: ICONS.userPlus },
      { title: "Set your student discount", icon: ICONS.percent },
      { title: "Manage claims and redemptions", icon: ICONS.chart },
    ],
    chips: ["Student offers", "Promo verification", "Redemption tracking"],
    emailPlaceholder: "you@yourbrand.com",
  },
  employee: {
    title: "partner with tdc",
    heading: "find your next student hire",
    subtitle: "create your company account, then post your first role.",
    steps: [
      { title: "Create your company account", icon: ICONS.building },
      { title: "Post a job or internship", icon: ICONS.briefcase },
      { title: "Review applicants and manage interviews", icon: ICONS.userPlus },
    ],
    chips: ["Jobs & internships", "Applicants", "Interviews"],
    emailPlaceholder: "you@company.com",
  },
  events: {
    title: "run events with tdc",
    heading: "Organize events for students",
    subtitle: "apply as an organizer. tdc reviews every organizer and every event before students see it.",
    steps: [
      { title: "Set up your organizer profile", icon: ICONS.userPlus },
      { title: "Submit your event for review", icon: ICONS.calendar },
      { title: "Track registrations", icon: ICONS.chart },
    ],
    chips: ["Free events", "Reviewed by tdc", "Registrations"],
    emailPlaceholder: "you@yoursociety.pk",
  },
};
// the portal named in the link (/signup?portal=events), if it's one of ours
const portalFromLink = () => {
  try { const p = new URLSearchParams(window.location.search).get("portal"); return { brand: "brand", employer: "employee", employee: "employee", events: "events" }[p] || ""; } catch { return ""; }
};

export default function Signup() {
  const { setUser, setToken } = useContext(AuthContext);
  const navigate = useNavigate();

  const [loading, setLoading] = useState(false);
  const [role, setRole] = useState(portalFromLink);
  const [eventsOpen, setEventsOpen] = useState(false);
  const [organizer, setOrganizer] = useState(EMPTY_ORGANIZER);
  const [showPassword, setShowPassword] = useState(false);
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [touchedFields, setTouchedFields] = useState({});
  const [error, setError] = useState("");

  const [formData, setFormData] = useState({
    fullName: "", brandName: "", email: "", phone: "",
    password: "", confirmPassword: "", city: "",
  });

  // City: searchable list as on the old page (empty = Karachi when the form is sent)
  const [citySearch, setCitySearch] = useState("");
  const [showCityDropdown, setShowCityDropdown] = useState(false);
  const cityDropdownRef = useRef(null);
  const cityInputRef = useRef(null);

  const filteredCities = useMemo(() => {
    if (!citySearch.trim()) return PAKISTAN_CITIES;
    const q = citySearch.toLowerCase().trim();
    return PAKISTAN_CITIES.filter((c) => c.toLowerCase().includes(q));
  }, [citySearch]);

  useEffect(() => {
    const handleClickOutside = (e) => {
      if (cityDropdownRef.current && !cityDropdownRef.current.contains(e.target)) setShowCityDropdown(false);
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSelectCity = (city) => {
    setFormData((prev) => ({ ...prev, city }));
    setCitySearch(city);
    setShowCityDropdown(false);
    setTouchedFields((prev) => ({ ...prev, city: true }));
  };

  useEffect(() => {
    document.title = pageTitle("partner sign up");
  }, []);
  // the Events option shows while the Event Creator is open (the public eventCreatorV1 flag)
  useEffect(() => {
    let live = true;
    eventsPortalOpen().then((on) => { if (live) setEventsOpen(on); });
    return () => { live = false; };
  }, []);

  const validatePassword = (p) => /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{6,}$/.test(p);
  const validatePhone = (n) => /^[0]\d{10}$/.test(n);
  const validateEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

  const handleChange = (e) => {
    setFormData({ ...formData, [e.target.name]: e.target.value });
    setError("");
  };

  const touch = (field) => setTouchedFields((t) => ({ ...t, [field]: true }));

  const isFieldValid = (field) => {
    switch (field) {
      case "fullName": return role === "employee" && formData.fullName.trim().length > 0;
      case "brandName": return role === "brand" && formData.brandName.trim().length > 0;
      case "email": return validateEmail(formData.email);
      case "phone": return role === "events" || validatePhone(formData.phone);
      case "password": return validatePassword(formData.password);
      case "confirmPassword": return formData.confirmPassword === formData.password && formData.confirmPassword.length > 0;
      case "role": return role !== "";
      case "terms": return agreeTerms;
      default: return true;
    }
  };

  const isFieldInvalid = (field) => touchedFields[field] && !isFieldValid(field);

  const FIELD_ERRORS = {
    fullName: "company name is required",
    brandName: "brand name is required",
    email: "enter a valid email",
    phone: "11 digits, starting with 0",
    password: "use upper and lower case letters and a number (6+ characters)",
    confirmPassword: "passwords don't match",
    role: "pick a portal type to continue",
    terms: "please accept the terms",
  };

  const errorFor = (field) => (isFieldInvalid(field) ? <span className="field-error" id={`${field}-err`}>{FIELD_ERRORS[field]}</span> : null);

  const autoLogin = async (email, password) => {
    try {
      const res = await axios.post(`${API}/auth/login`, { email, password });
      const { token, user } = res.data;
      axios.defaults.headers.common["Authorization"] = `Bearer ${token}`;
      setToken(token);
      setUser(user);
      return { success: true, user, token };
    } catch (error) {
      return { success: false, error: error.response?.data?.message || "Auto-login failed" };
    }
  };

  const organizerErrs = role === "events" ? organizerErrors(organizer) : {};
  const shownOrganizerErrs = Object.fromEntries(Object.entries(organizerErrs).filter(([k]) => touchedFields.organizer || touchedFields[`org.${k}`]));

  // Events: a new Events account and its application (only the Events fields are sent)
  const handleEventsSignup = async () => {
    setTouchedFields({ email: true, password: true, confirmPassword: true, terms: true, role: true, organizer: true });
    const errors = [];
    if (!validateEmail(formData.email)) errors.push("please enter a valid email");
    if (!validatePassword(formData.password)) errors.push("password needs upper and lower case letters and a number (6+ characters)");
    if (formData.password !== formData.confirmPassword) errors.push("passwords don't match");
    if (!agreeTerms) errors.push("please agree to the terms");
    errors.push(...Object.values(organizerErrs));
    if (errors.length > 0) { setError(errors.join("\n")); return; }
    signupEvent("sent", "events");
    try {
      setLoading(true);
      const r = await applyNew({ ...organizerBody(organizer), email: formData.email, password: formData.password });
      signupEvent("done", "events"); // before signing in: once signed in, the Pixel stops
      const loginResult = await autoLogin(formData.email, formData.password);
      if (loginResult.success && organizer.verificationMethod === "document" && organizer.file && r?.workspace?.id) {
        try { await uploadDocumentWithToken(r.workspace.id, organizer.file, organizer.documentKind, loginResult.token); } catch { /* the status screen offers the upload again */ }
      }
      if (loginResult.success) navigate("/event-creator");
      else navigate("/login?portal=events");
    } catch (err) {
      setError(err.response?.data?.message || err.response?.data?.error || "sign up failed. please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async (e) => {
    e.preventDefault();
    setError("");
    if (role === "events") return handleEventsSignup();

    const allFields = {
      role: true, email: true, phone: true,
      password: true, confirmPassword: true, terms: true, city: true,
    };
    if (role === "brand") allFields.brandName = true;
    else if (role === "employee") allFields.fullName = true;
    setTouchedFields(allFields);

    const errors = [];
    if (!role) errors.push("please pick a portal type");
    if (role === "brand" && !formData.brandName.trim()) errors.push("brand name is required");
    if (role === "employee" && !formData.fullName.trim()) errors.push("company name is required");
    if (!validateEmail(formData.email)) errors.push("please enter a valid email");
    if (!validatePhone(formData.phone)) errors.push("phone must be 11 digits starting with 0");
    if (!validatePassword(formData.password)) errors.push("password needs upper and lower case letters and a number (6+ characters)");
    if (formData.password !== formData.confirmPassword) errors.push("passwords don't match");
    if (!agreeTerms) errors.push("please agree to the terms");

    if (errors.length > 0) {
      setError(errors.join("\n"));
      return;
    }
    signupEvent("sent", role);

    try {
      setLoading(true);
      const finalCity = formData.city?.trim() || "Karachi";

      const data = {
        role, email: formData.email, password: formData.password,
        phone: formData.phone, city: finalCity,
      };

      if (role === "brand") data.brandName = formData.brandName;
      else if (role === "employee") data.fullName = formData.fullName;
      else data.fullName = formData.fullName || "";

      await axios.post(`${API}/auth/signup`, data, {
        headers: { "Content-Type": "application/json" },
      });
      signupEvent("done", role); // before signing in: once signed in, the Pixel stops

      const loginResult = await autoLogin(formData.email, formData.password);

      if (loginResult.success) {
        const { user } = loginResult;
        if (user.role === "admin") navigate("/admin");
        else if (user.role === "brand") navigate("/discount");
        else if (user.role === "employee") navigate("/employee-dashboard");
        else if (user.role === "traveler") navigate("/traveler-dashboard");
        else navigate("/home");
      } else {
        alert(`${role === "brand" ? "Brand" : "Employer"} account created! Please log in.`);
        navigate("/login");
      }
    } catch (err) {
      setError(err.response?.data?.error || err.response?.data?.message || "sign up failed. please try again.");
    } finally {
      setLoading(false);
    }
  };

  const nameField = role === "brand" ? "brandName" : "fullName";
  const isEvents = role === "events";
  const content = SIGNUP_CONTENT[role] || SIGNUP_CONTENT.general;

  return (
    <div className="tdcw partner-signup">
      <main className="split">
        <div className="split-form">
          <Logo />
          <form className="form-col" onSubmit={handleSignup} noValidate>
            <div className="signup-heading">
              <h1>{content.title}<span className="dot" aria-hidden="true">.</span></h1>
              <p className="muted">{content.subtitle}</p>
            </div>

            {error && <div className="alert alert-error" role="alert">{error}</div>}

            <div className="field">
              <label htmlFor="portalType">portal type</label>
              <select
                id="portalType"
                className={`input ${isFieldInvalid("role") ? "invalid" : ""}`}
                value={role}
                onChange={(e) => { setRole(e.target.value); touch("role"); setError(""); }}
                aria-describedby={isFieldInvalid("role") ? "role-err" : undefined}
              >
                <option value="">choose a portal…</option>
                <option value="brand">Brand</option>
                <option value="employee">Employer</option>
                {(eventsOpen || role === "events") && <option value="events">Events</option>}
              </select>
              {errorFor("role")}
            </div>

            {isEvents && <OrganizerFields value={organizer} onChange={(v) => { setOrganizer(v); setError(""); }} errors={shownOrganizerErrs} />}

            {role && !isEvents && (
              <div className="field">
                <label htmlFor={nameField}>{role === "brand" ? "brand name" : "company name"}</label>
                <input
                  id={nameField}
                  name={nameField}
                  className={`input ${isFieldInvalid(nameField) ? "invalid" : ""}`}
                  value={role === "brand" ? formData.brandName : formData.fullName}
                  onChange={handleChange}
                  onBlur={() => touch(nameField)}
                  placeholder={role === "brand" ? "e.g. Dear Croissant" : "e.g. your company"}
                  autoComplete="organization"
                />
                {errorFor(nameField)}
              </div>
            )}

            <div className="field">
              <label htmlFor="email">email</label>
              <input id="email" name="email" type="email" className={`input ${isFieldInvalid("email") ? "invalid" : ""}`} value={formData.email} onChange={handleChange} onBlur={() => touch("email")} placeholder={content.emailPlaceholder} autoComplete="email" />
              {errorFor("email")}
            </div>

            {!isEvents && <div className="field">
              <label htmlFor="phone">phone</label>
              <input id="phone" name="phone" type="tel" inputMode="numeric" maxLength={11} className={`input ${isFieldInvalid("phone") ? "invalid" : ""}`} value={formData.phone} onChange={handleChange} onBlur={() => touch("phone")} placeholder="03XXXXXXXXX" autoComplete="tel" />
              {errorFor("phone")}
            </div>}

            {!isEvents && <div className="field city-field" ref={cityDropdownRef}>
              <label htmlFor="city">city <span className="muted" style={{ fontWeight: 500 }}>(default: Karachi)</span></label>
              <div className="city-input">
                <input
                  ref={cityInputRef}
                  id="city" name="city" type="text" className="input" autoComplete="off"
                  placeholder="search your city"
                  role="combobox" aria-expanded={showCityDropdown} aria-controls="city-list" aria-autocomplete="list"
                  value={citySearch}
                  onChange={(e) => {
                    setCitySearch(e.target.value);
                    setShowCityDropdown(true);
                    if (e.target.value !== formData.city) setFormData((prev) => ({ ...prev, city: "" }));
                  }}
                  onFocus={() => setShowCityDropdown(true)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setShowCityDropdown(false);
                    if (e.key === "Enter" && showCityDropdown && filteredCities.length) { e.preventDefault(); handleSelectCity(filteredCities[0]); }
                  }}
                />
                {formData.city && (
                  <button
                    type="button" className="city-clear" aria-label="clear city"
                    onClick={() => { setFormData((prev) => ({ ...prev, city: "" })); setCitySearch(""); cityInputRef.current?.focus(); }}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
                  </button>
                )}
              </div>
              {showCityDropdown && (
                <div className="city-list" id="city-list" role="listbox" aria-label="cities">
                  {filteredCities.length > 0 ? (
                    filteredCities.map((city) => (
                      <div
                        key={city}
                        role="option" aria-selected={formData.city === city}
                        className={`city-row ${formData.city === city ? "on" : ""}`}
                        onMouseDown={(e) => { e.preventDefault(); handleSelectCity(city); }}
                      >
                        <span>{city}</span>
                        {formData.city === city && (
                          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10" /></svg>
                        )}
                      </div>
                    ))
                  ) : (
                    <div className="city-empty">no match. Karachi will be used.</div>
                  )}
                </div>
              )}
            </div>}

            <div className="signup-passwords">
              <div className="field">
                <label htmlFor="password">password</label>
                <div className="pw-wrap">
                  <input id="password" name="password" type={showPassword ? "text" : "password"} className={`input ${isFieldInvalid("password") ? "invalid" : ""}`} value={formData.password} onChange={handleChange} onBlur={() => touch("password")} placeholder="6+ characters, Aa and a number" autoComplete="new-password" />
                  <button type="button" className="pw-toggle" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? "hide password" : "show password"}>
                    {showPassword ? "hide" : "show"}
                  </button>
                </div>
                {errorFor("password")}
              </div>

              <div className="field">
                <label htmlFor="confirmPassword">confirm password</label>
                <input id="confirmPassword" name="confirmPassword" type={showPassword ? "text" : "password"} className={`input ${isFieldInvalid("confirmPassword") ? "invalid" : ""}`} value={formData.confirmPassword} onChange={handleChange} onBlur={() => touch("confirmPassword")} placeholder="type it again" autoComplete="new-password" />
                {errorFor("confirmPassword")}
              </div>
            </div>

            <div className="field">
              <label className="check">
                <input type="checkbox" checked={agreeTerms} onChange={(e) => { setAgreeTerms(e.target.checked); touch("terms"); }} />
                <span>I agree to the Terms and Privacy Policy</span>
              </label>
              {errorFor("terms")}
            </div>

            <button type="submit" className="btn btn-primary btn-block" disabled={loading}>
              {loading ? (<><span className="spinner" aria-hidden="true" /> creating your account</>) : isEvents ? "apply for events" : "create account"}
            </button>

            <p className="muted signup-login">
              already a partner? <Link to={isEvents ? "/login?portal=events" : "/login"} style={{ fontWeight: 700 }}>log in</Link>
            </p>
          </form>
        </div>

        <aside className="split-aside on-dark">
          <div className="signup-aside-content">
            <div className="eyebrow">what you get</div>
            <h2>{content.heading}<span className="dot" aria-hidden="true">.</span></h2>
            <ol>
              {content.steps.map((step, index) => (
                <li key={step.title}><IconTile d={step.icon} n={index + 1} /><div><b>{step.title}</b></div></li>
              ))}
            </ol>
            <div className="aside-chips">
              {content.chips.map((chip) => <span key={chip}>{chip}</span>)}
            </div>
          </div>
        </aside>
      </main>
    </div>
  );
}
