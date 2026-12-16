// Brand portal: Revenue (feat/brand-revenue). The brand's own revenue through tdc, from the shared server answer
// (GET /api/brand-revenue/me): the same numbers an admin sees when opening this brand.
import React from "react";
import RevenueView from "./RevenueView";
import { revenueApi, revenueCsv } from "../portal/revenueApi";

export default function BrandRevenue() {
  return <RevenueView title="revenue" load={revenueApi.mine} csv={revenueCsv.mine} />;
}
