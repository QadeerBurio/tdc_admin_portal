// Brand portal: redemptions and revenue live inside insights as tabs (overview, redemptions, revenue), not as their
// own sidebar items. The old /savinghistory and /revenue links open the matching tab.
import React from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter, Routes, Route, Navigate, useLocation } from "react-router-dom";
import InsightsTabs, { INSIGHTS_TABS, insightsTabFor } from "./InsightsTabs";
import RedemptionTabs from "./RedemptionTabs";
import { BRAND_MENU } from "../portal/PortalNav";

jest.mock("../portal/Ico", () => () => null);
// jest cannot load react-router v7 here (see PortalNav.test.js): a small in-memory router with the same API
jest.mock("react-router-dom", () => {
  const R = require("react");
  const Ctx = R.createContext(null);
  const MemoryRouter = ({ initialEntries = ["/"], children }) => {
    const [pathname, setPath] = R.useState(initialEntries[0]);
    return R.createElement(Ctx.Provider, { value: { pathname, go: setPath } }, children);
  };
  const useLocation = () => ({ pathname: R.useContext(Ctx).pathname });
  const useInRouterContext = () => R.useContext(Ctx) !== null;
  const Link = ({ to, children, ...p }) => {
    const { go } = R.useContext(Ctx);
    return R.createElement("a", { href: to, ...p, onClick: (e) => { e.preventDefault(); go(to); } }, children);
  };
  const Route = () => null;
  const Routes = ({ children }) => {
    const { pathname } = R.useContext(Ctx);
    const hit = R.Children.toArray(children).find((c) => c.props.path === pathname);
    return hit ? hit.props.element : null;
  };
  const Navigate = ({ to }) => { const { go } = R.useContext(Ctx); R.useEffect(() => go(to), [go, to]); return null; };
  return { MemoryRouter, Routes, Route, Navigate, Link, useLocation, useInRouterContext };
});

const Where = () => <output data-testid="where">{useLocation().pathname}</output>;
const Page = ({ name }) => <div><InsightsTabs /><h1>{name}</h1><Where /></div>;
// the same routes as the brand shell in AppNavigator.js
const app = (path) => render(
  <MemoryRouter initialEntries={[path]}>
    <Routes>
      <Route path="/insights" element={<Page name="overview page" />} />
      <Route path="/insights/redemptions" element={<Page name="redemptions page" />} />
      <Route path="/insights/revenue" element={<Page name="revenue page" />} />
      <Route path="/claimedUsers" element={<div><InsightsTabs /><RedemptionTabs /><h1>claimed page</h1></div>} />
      <Route path="/savinghistory" element={<Navigate to="/insights/redemptions" replace />} />
      <Route path="/revenue" element={<Navigate to="/insights/revenue" replace />} />
    </Routes>
  </MemoryRouter>,
);
const tab = (name) => screen.getByRole("link", { name });

test("the brand sidebar has insights, and no separate redemptions or revenue items", () => {
  const ids = BRAND_MENU[0].items.map((i) => i[0]);
  expect(ids).toContain("insights");
  expect(ids).not.toContain("redemptions");
  expect(ids).not.toContain("revenue");
  expect(BRAND_MENU[0].items.find((i) => i[0] === "insights")[4]).toBe("/insights");
});

test("insights shows three tabs, overview selected first", () => {
  app("/insights");
  expect(screen.getByRole("navigation", { name: "insights sections" })).toBeInTheDocument();
  expect(INSIGHTS_TABS.map((t) => t[1])).toEqual(["overview", "redemptions", "revenue"]);
  expect(tab("overview")).toHaveAttribute("aria-current", "page");
  // links: the open tab is aria-current (aria-selected is not allowed on a link, WCAG)
  for (const a of screen.getAllByRole("link")) expect(a).not.toHaveAttribute("aria-selected");
  expect(tab("redemptions")).not.toHaveAttribute("aria-current");
  expect(tab("revenue")).toHaveAttribute("href", "/insights/revenue");
});

test("clicking a tab opens its section and selects it", () => {
  app("/insights");
  fireEvent.click(tab("redemptions"));
  expect(screen.getByRole("heading", { name: "redemptions page" })).toBeInTheDocument();
  expect(tab("redemptions")).toHaveAttribute("aria-current", "page");
  expect(tab("overview")).not.toHaveAttribute("aria-current");
  fireEvent.click(tab("revenue"));
  expect(screen.getByRole("heading", { name: "revenue page" })).toBeInTheDocument();
  expect(tab("revenue")).toHaveAttribute("aria-current", "page");
  fireEvent.click(tab("overview"));
  expect(screen.getByRole("heading", { name: "overview page" })).toBeInTheDocument();
});

test("old links open the matching insights tab", async () => {
  app("/savinghistory");
  await screen.findByRole("heading", { name: "redemptions page" });
  expect(screen.getByTestId("where")).toHaveTextContent("/insights/redemptions");
  expect(tab("redemptions")).toHaveAttribute("aria-current", "page");
});

test("the old revenue link opens the revenue tab", async () => {
  app("/revenue");
  await screen.findByRole("heading", { name: "revenue page" });
  expect(screen.getByTestId("where")).toHaveTextContent("/insights/revenue");
  expect(tab("revenue")).toHaveAttribute("aria-current", "page");
});

test("claimed students sits under the redemptions tab, and leads back to it", () => {
  app("/claimedUsers");
  const [insightsRedemptions, backToRedemptions] = screen.getAllByRole("link", { name: "redemptions" });
  expect(insightsRedemptions).toHaveAttribute("aria-current", "page");
  expect(backToRedemptions).toHaveAttribute("href", "/insights/redemptions");
});

test("the tab for a path, trailing slash or not", () => {
  expect(insightsTabFor("/insights/")).toBe("/insights");
  expect(insightsTabFor("/insights/revenue/")).toBe("/insights/revenue");
  expect(insightsTabFor("/home")).toBe("");
});

test("outside a router the tabs are not drawn", () => {
  const { container } = render(<InsightsTabs />);
  expect(container).toBeEmptyDOMElement();
});
