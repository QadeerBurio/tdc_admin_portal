// src/web/CookieConsent.js: the cookie banner and the page tracker for the Meta Pixel (src/web/metaPixel.js).
// Mounted only for visitors who aren't signed in (AppNavigator); shown only on the public pages, only when a Pixel id
// is set for this build. "accept" and "decline" look and weigh the same. No answer = nothing loads.
import React, { useEffect, useState } from "react";
import { useLocation, Link } from "react-router-dom";
import "./web.css";
import { configured, getChoice, setChoice, isPublicPath, pageShown, deps, OPEN_CHOICES_EVENT, openChoices } from "./metaPixel";

/** PageView (and ViewContent on the deals / partner pages) on each public page, after "accept" only */
export function PixelTracker() {
  const { pathname } = useLocation();
  useEffect(() => {
    pageShown(pathname);
  }, [pathname]);
  // the moment a visitor accepts, the page they're on counts too
  useEffect(() => {
    const on = () => pageShown(deps.win()?.location?.pathname);
    window.addEventListener("tdc:cookie-accepted", on);
    return () => window.removeEventListener("tdc:cookie-accepted", on);
  }, []);
  return null;
}

export function CookieBanner() {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(() => getChoice() == null);
  useEffect(() => {
    const reopen = () => setOpen(true);
    window.addEventListener(OPEN_CHOICES_EVENT, reopen);
    return () => window.removeEventListener(OPEN_CHOICES_EVENT, reopen);
  }, []);
  if (!configured() || !open || !isPublicPath(pathname) || deps.signedIn()) return null;
  const choose = (choice) => {
    setOpen(false);
    setChoice(choice);
    if (choice === "accepted") window.dispatchEvent(new Event("tdc:cookie-accepted"));
  };
  return (
    <div className="tdcw">
      <section className="cookie-banner" aria-label="cookie choices">
        <p>
          can we use the Meta Pixel? it tells Meta which of our ads brought you here, so we stop paying for the ones that
          don't. nothing from Meta loads unless you accept. <Link to="/privacy">privacy policy</Link>
        </p>
        <div className="cookie-actions">
          <button type="button" className="btn btn-secondary" onClick={() => choose("declined")}>decline</button>
          <button type="button" className="btn btn-secondary" onClick={() => choose("accepted")}>accept</button>
        </div>
      </section>
    </div>
  );
}

/** "cookie choices": opens the banner again (only in a build with a Pixel id: otherwise there is nothing to choose) */
export function CookieChoicesLink({ className = "linklike" }) {
  if (!configured()) return null;
  return <button type="button" className={className} onClick={openChoices}>cookie choices</button>;
}
