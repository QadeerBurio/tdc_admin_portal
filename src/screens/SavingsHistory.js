// Redemptions (design/portal/BrRedemptions): every completed visit, in-store (QR) and online (promo code).
import React, { useState, useEffect, useContext } from "react";
import { AuthContext } from "../context/AuthContext";
import axios from "axios";
import Ico from "../portal/Ico";
import InsightsTabs from "./InsightsTabs";
import { Button, Select, DateInput, SearchInput, Segmented, StatCard, EmptyState, PageLoading, Pill } from "../portal/kit";
import "./styles/BrandPortal.css";
import { redemptionPlace } from "../portal/storeBadge";
import { API_ORIGIN } from "../config/api";

// fix/revenue-consistency: the totals are the server's (services/brandRevenue), the same as the Revenue page for the
// same period: Revenue (paid by students), Sales before discount, Discount given, Transactions, Students
const pkr = (n) => `₨ ${(Number(n) || 0).toLocaleString("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
const SOURCE_LABEL = { loyalty: "loyalty reward", surprise_box: "Surprise Box", reward: "reward" };

const SavingsHistory = () => {
  const { token } = useContext(AuthContext);
  // feat/brand-revenue: filtered, sorted and paged on the server; dates are Karachi days worked out there, so a sale
  // never moves to another day because of the browser's timezone. The cards are the totals of every matching sale.
  const [filteredHistory, setFilteredHistory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");
  const [sortField, setSortField] = useState("date");
  const [sortDirection, setSortDirection] = useState("desc");
  const [showFilters, setShowFilters] = useState(false);
  const [dateRange, setDateRange] = useState({ start: "", end: "" });
  const [redemptionType, setRedemptionType] = useState("all"); // "all" | "qr" | "promo"
  const [platform, setPlatform] = useState("all"); // "all" | "shopify" | "woocommerce" | "in-store" | "custom"
  const [page, setPage] = useState(1);
  const [paging, setPaging] = useState({ total: 0, pages: 1, pageSize: 50 });
  const [loadError, setLoadError] = useState("");
  const [brandStats, setBrandStats] = useState({
    revenue: 0, sales: 0, discount: 0, transactions: 0, students: 0,
    topPerformingOffer: "",
    onlineCount: 0,
    inStoreCount: 0,
  });

  const queryParams = (p = page, size = 50) => ({
    page: p, pageSize: size, sort: sortField, dir: sortDirection,
    ...(searchTerm.trim() ? { q: searchTerm.trim() } : {}),
    ...(redemptionType !== "all" ? { type: redemptionType } : {}),
    ...(platform !== "all" ? { platform } : {}),
    ...(dateRange.start || dateRange.end ? { from: dateRange.start || dateRange.end, to: dateRange.end || dateRange.start } : {}),
  });

  useEffect(() => { setPage(1); }, [searchTerm, dateRange, sortField, sortDirection, redemptionType, platform]);
  useEffect(() => {
    const t = setTimeout(fetchHistory, searchTerm ? 300 : 0); // typing: one request when it settles
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, page, searchTerm, dateRange, sortField, sortDirection, redemptionType, platform]);

  const fetchHistory = async () => {
    try {
      const res = await axios.get(`${API_ORIGIN}/api/offers/savings-report`, { headers: { Authorization: `Bearer ${token}` }, params: queryParams() });
      const items = Array.isArray(res.data?.items) ? res.data.items : [];
      setFilteredHistory(items);
      setPaging({ total: res.data?.total || 0, pages: res.data?.pages || 1, pageSize: res.data?.pageSize || 50 });
      const t = res.data?.totals || {};
      setBrandStats({
        revenue: t.revenue ?? t.paid ?? 0,
        sales: t.sales ?? t.bill ?? 0,
        discount: t.discount ?? t.saved ?? 0,
        transactions: t.transactions ?? res.data?.total ?? 0,
        students: t.students ?? 0,
        topPerformingOffer: t.topOffer || "No data",
        onlineCount: t.online || 0,
        inStoreCount: t.inStore || 0,
      });
      setLoadError("");
    } catch (err) {
      setFilteredHistory([]);
      setLoadError(err?.response?.data?.message || "Could not load the redemptions.");
    } finally {
      setTimeout(() => setLoading(false), 200);
    }
  };

  // every matching sale (all pages), for the CSV
  const fetchAll = async () => {
    const all = [];
    for (let p = 1; p <= 100; p += 1) {
      const res = await axios.get(`${API_ORIGIN}/api/offers/savings-report`, { headers: { Authorization: `Bearer ${token}` }, params: queryParams(p, 200) });
      all.push(...(res.data?.items || []));
      if (p >= (res.data?.pages || 1)) break;
    }
    return all;
  };

  const downloadCSV = async () => {
    const allRows = await fetchAll().catch(() => filteredHistory);
    const headers = [
      "Student (first name)",
      "University",
      "Brand/Offer",
      "Type",
      "Platform",
      "Promo Code",
      "Bill Amount (PKR)",
      "Saved Amount (PKR)",
      "Paid Amount (PKR)",
      "Date",
    ];

    const rows = allRows.map(item => [
      item.name || "",
      item.university || "",
      item.brand || "",
      SOURCE_LABEL[item.redemptionType] || (item.redemptionType === "promo" ? "Online" : "In-Store"),
      item.platform || "in-store",
      item.promoCode || "-",
      item.bill == null ? "" : Number(item.bill).toFixed(2),
      item.bill == null ? "" : Number(item.saved || 0).toFixed(2),
      item.bill == null ? "" : Number(item.paid ?? item.bill - (item.saved || 0)).toFixed(2),
      new Date(item.date).toLocaleString(),
    ]);

    const csvContent =
      "data:text/csv;charset=utf-8," +
      headers.map(h => `"${h}"`).join(",") +
      "\n" +
      rows.map(e => e.map(v => `"${String(v).replace(/"/g, '""')}"`).join(",")).join("\n");

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute(
      "download",
      `Savings_Report_${new Date().toISOString().split("T")[0]}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleSort = (field) => {
    if (sortField === field) {
      setSortDirection(sortDirection === "asc" ? "desc" : "asc");
    } else {
      setSortField(field);
      setSortDirection("asc");
    }
  };

  const clearFilters = () => {
    setSearchTerm("");
    setDateRange({ start: "", end: "" });
    setRedemptionType("all");
    setPlatform("all");
    setShowFilters(false);
  };

  const getSortIcon = (field) => {
    if (sortField !== field) return null;
    return <Ico kind={sortDirection === "asc" ? "chevronUp" : "chevronDown"} tone="plain" size={14} />;
  };

  const hasActiveFilters =
    searchTerm ||
    dateRange.start ||
    dateRange.end ||
    redemptionType !== "all" ||
    platform !== "all";

  const getPlatformBadge = (item) => {
    if (item.redemptionType === "qr") {
      return <Pill tone="orange">in-store</Pill>;
    }
    if (SOURCE_LABEL[item.redemptionType]) return <Pill tone="purple">{SOURCE_LABEL[item.redemptionType]}{item.combined ? " + offer" : ""}</Pill>;

    // the store the code was used on, or "checked by brand" (promo code verify)
    const { tone, label } = redemptionPlace(item.platform);
    return <Pill tone={tone}>{label}</Pill>;
  };

  const sortTh = (field, label) => (
    <th aria-sort={sortField === field ? (sortDirection === "asc" ? "ascending" : "descending") : undefined}>
      <button type="button" className="k-th-sort" onClick={() => handleSort(field)}>{label} {getSortIcon(field)}</button>
    </th>
  );

  return (
    <div className="tdcp k-page" data-screen="brand-redemptions">
      <div className="k-head">
        <div className="br-title">
          <Ico kind="receipt" tone="blue" size={56} />
          <div>
            <h1>redemptions<span className="dot" aria-hidden="true">.</span></h1>
            <p>every completed visit, in-store and online.</p>
          </div>
        </div>
        <div className="k-actions">
          <Button icon="download" onClick={downloadCSV} disabled={filteredHistory.length === 0}>export report</Button>
        </div>
      </div>

      <InsightsTabs />

      <div className="k-stats">
        <StatCard label="Revenue (paid by students)" value={pkr(brandStats.revenue)} sub="after discount" icon="coin" tone="green" />
        <StatCard label="Sales before discount" value={pkr(brandStats.sales)} icon="receipt" tone="sand" />
        <StatCard label="Discount given" value={pkr(brandStats.discount)} icon="tag" tone="red" />
        <StatCard label="Transactions" value={brandStats.transactions.toLocaleString()} sub="a bill paid two ways counts once" icon="check" tone="blue" />
        <StatCard label="Students" value={brandStats.students.toLocaleString()} icon="users" tone="orange" />
        <StatCard
          label="online / in-store"
          value={`${brandStats.onlineCount} / ${brandStats.inStoreCount}`}
          icon="store"
          tone="purple"
        />
      </div>

      <div className="k-toolbar">
        <Segmented
          label="filter by type"
          value={redemptionType}
          onChange={setRedemptionType}
          options={[
            { value: "all", label: "all" },
            { value: "qr", label: "in-store (QR)" },
            { value: "promo", label: "online (promo code)" },
            { value: "loyalty", label: "loyalty" },
            { value: "surprise_box", label: "Surprise Box" },
            { value: "reward", label: "rewards" },
          ]}
        />
        <Select aria-label="platform" style={{ width: "auto" }} value={platform} onChange={(e) => setPlatform(e.target.value)}>
          <option value="all">all platforms</option>
          <option value="in-store">in-store</option>
          <option value="shopify">Shopify</option>
          <option value="woocommerce">WooCommerce</option>
          <option value="none">checked by brand</option>
        </Select>
      </div>

      <div className="k-toolbar">
        <SearchInput
          className="k-grow"
          aria-label="search redemptions"
          placeholder="Search by name, roll no, promo code..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
        />
        <Button variant={showFilters ? "primary" : "secondary"} icon="calendar" onClick={() => setShowFilters(!showFilters)}>dates</Button>
        {hasActiveFilters && (
          <Button variant="ghost" icon="close" onClick={clearFilters}>clear</Button>
        )}
      </div>

      {showFilters && (
        <div className="k-toolbar">
          <DateInput aria-label="from date" style={{ width: "auto" }} value={dateRange.start} onChange={(e) => setDateRange({ ...dateRange, start: e.target.value })} />
          <span className="k-muted">to</span>
          <DateInput aria-label="to date" style={{ width: "auto" }} value={dateRange.end} onChange={(e) => setDateRange({ ...dateRange, end: e.target.value })} />
        </div>
      )}

      <div className="k-table-card">
        <div className="k-table-scroll">
          <table className="k-table" style={{ minWidth: 820 }}>
            <thead>
              <tr>
                {sortTh("date", "date")}
                {sortTh("name", "customer")}
                {sortTh("brand", "offer")}
                <th>type</th>
                {sortTh("bill", "bill")}
                {sortTh("saved", "discount")}
                <th>paid</th>
              </tr>
            </thead>
            {!loading && filteredHistory.length > 0 && (
              <tbody>
                {filteredHistory.map((item, index) => (
                  <tr key={index}>
                    <td className="br-nowrap">
                      {new Date(item.date).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })}
                    </td>
                    <td>
                      <div className="vr-cell">
                        <b>{item.name || "N/A"}</b>
                        {item.university && item.university !== "N/A" && (
                          <span className="k-muted">{item.university}</span>
                        )}
                      </div>
                    </td>
                    <td>{item.brand}</td>
                    <td>
                      <div className="vr-cell">
                        {getPlatformBadge(item)}
                        {item.promoCode && <span className="vr-mono k-muted">{item.promoCode}</span>}
                      </div>
                    </td>
                    {item.bill == null ? (
                      <><td className="br-nowrap k-muted" colSpan={3}>no bill entered</td></>
                    ) : (
                      <>
                        <td className="br-nowrap">{pkr(item.bill)}</td>
                        <td className="br-nowrap br-off">- {pkr(item.saved)}</td>
                        <td className="br-nowrap"><b>{pkr(item.paid ?? item.bill - (item.saved || 0))}</b></td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            )}
          </table>
        </div>
        {loading ? (
          <PageLoading label="Loading transaction records..." />
        ) : filteredHistory.length === 0 ? (
          <EmptyState icon="receipt" tone="blue" title="No Redemption found" text="Try adjusting your search or filters" />
        ) : null}
      </div>

      {loadError && <div className="k-note bad" role="alert">{loadError} <Button size="sm" variant="secondary" onClick={fetchHistory}>try again</Button></div>}
      {paging.total > 0 && (
        <div className="br-foot">
          <span>{`Page ${page} of ${paging.pages} · ${paging.total.toLocaleString()} transactions`}</span>
          <span>
            <Button size="sm" variant="secondary" disabled={page <= 1} onClick={() => setPage(page - 1)}>previous</Button>{" "}
            <Button size="sm" variant="secondary" disabled={page >= paging.pages} onClick={() => setPage(page + 1)}>next</Button>
          </span>
          <span data-testid="redemptions-totals">Revenue (paid by students): <strong>{pkr(brandStats.revenue)}</strong> · Sales before discount: {pkr(brandStats.sales)} · Discount given: {pkr(brandStats.discount)} · Transactions: {brandStats.transactions.toLocaleString()}</span>
        </div>
      )}
    </div>
  );
};

export default SavingsHistory;
