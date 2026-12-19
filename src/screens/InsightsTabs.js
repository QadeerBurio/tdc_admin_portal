// Brand portal: the insights tabs. Insights holds three sections, each on its own URL, so a link or a refresh opens
// the same tab: overview (/insights), redemptions (/insights/redemptions) and revenue (/insights/revenue).
// The old /savinghistory and /revenue links redirect here (AppNavigator.js). Claimed students (/claimedUsers) sit
// under redemptions. Outside a router (screen tests) the tabs are not drawn.
import React from "react";
import { Link, useInRouterContext, useLocation } from "react-router-dom";
import Ico from "../portal/Ico";

export const INSIGHTS_TABS = [
  ["/insights", "overview", "chart", ["/insights"]],
  ["/insights/redemptions", "redemptions", "receipt", ["/insights/redemptions", "/claimedUsers"]],
  ["/insights/revenue", "revenue", "coin", ["/insights/revenue"]],
];

/** the tab a path belongs to ("" when none) */
export const insightsTabFor = (pathname) => {
  const p = String(pathname || "").replace(/\/+$/, "") || "/";
  const hit = INSIGHTS_TABS.find(([, , , paths]) => paths.includes(p));
  return hit ? hit[0] : "";
};

// screen tests may mock react-router-dom without useInRouterContext: then there is no router
const useInRouter = typeof useInRouterContext === "function" ? useInRouterContext : () => false;

function Tabs() {
  const { pathname } = useLocation();
  const current = insightsTabFor(pathname);
  return (
    <nav className="k-tabs bi-tabs" aria-label="insights sections" data-testid="insights-tabs">
      {INSIGHTS_TABS.map(([to, label, icon]) => (
        <Link key={to} to={to} className="k-tab" aria-current={current === to ? "page" : undefined}>
          <Ico kind={icon} tone="plain" size={17} />{label}
        </Link>
      ))}
    </nav>
  );
}

export default function InsightsTabs() {
  return useInRouter() ? <Tabs /> : null;
}
