// AdminStoreConnections.js — every brand's store connection (feat/store-connect). Admin → brands → store connections.
// Platform / status / health filters, last event, error, the events of one connection (drawer), force disconnect
// (brands.approve). Server: routes/adminStoreConnections.routes.js (brands.view to see). No secret ever reaches it.
import React, { useCallback, useContext, useEffect, useState } from "react";
import { adminStoreApi } from "../services/storeConnectApi";
import { AdminAccessContext } from "../portal/adminAccess";
import { Button, Drawer, EmptyState, Facts, PageHeader, Pill, Segmented, Select, Table, confirmDialog, toast } from "../portal/kit";
import "./styles/BrandPortal.css"; // .sc-error (shared with StoreConnect)

const NAME = { shopify: "Shopify", woocommerce: "WooCommerce", custom: "custom website" };
const STATUS = { connected: "green", pending: "yellow", error: "red", disconnected: "sand" };
const when = (d) => (d ? new Date(d).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "never");

export default function AdminStoreConnections() {
  const access = useContext(AdminAccessContext);
  const canDisconnect = !access?.can || access.can("brands.approve");
  const [platform, setPlatform] = useState("");
  const [status, setStatus] = useState("");
  const [health, setHealth] = useState("");
  const [data, setData] = useState({ connections: [], counts: {} });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(null); // { connection, events, rejections }

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const r = await adminStoreApi.list({ ...(platform && { platform }), ...(status && { status }), ...(health && { health }) });
      setData({ connections: r.connections || [], counts: r.counts || {} });
      setError("");
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [platform, status, health]);
  useEffect(() => { load(); }, [load]);

  const view = async (row) => {
    try {
      const r = await adminStoreApi.events(row.id);
      setOpen({ ...r, brand: row.brand });
    } catch (e) {
      toast(e.message, "bad");
    }
  };
  const disconnect = async (row) => {
    if (!(await confirmDialog(`Disconnect ${row.brand.name}'s ${NAME[row.platform]} store? The brand can connect again.`, { confirmLabel: "disconnect" }))) return;
    try {
      const r = await adminStoreApi.disconnect(row.id);
      toast(r.message || "disconnected", "ok");
      setOpen(null);
      load();
    } catch (e) {
      toast(e.message, "bad");
    }
  };

  return (
    <div className="tdcp k-page" data-screen="admin-store-connections">
      <PageHeader title="store connections" sub={`${data.counts.total ?? 0} active · ${data.counts.warning ?? 0} without orders for 7 days · ${data.counts.error ?? 0} with an error`} />
      <div className="k-toolbar" style={{ display: "flex", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
        <Select aria-label="platform" value={platform} onChange={(e) => setPlatform(e.target.value)} style={{ maxWidth: 220 }}>
          <option value="">all platforms</option>
          {Object.entries(NAME).map(([id, n]) => <option key={id} value={id}>{n}</option>)}
        </Select>
        <Select aria-label="status" value={status} onChange={(e) => setStatus(e.target.value)} style={{ maxWidth: 220 }}>
          <option value="">all active</option>
          <option value="connected">connected</option>
          <option value="pending">pending</option>
          <option value="error">error</option>
          <option value="disconnected">disconnected</option>
        </Select>
        <Segmented label="health" value={health} onChange={setHealth} options={[{ value: "", label: "any" }, { value: "warning", label: "no orders 7 days" }, { value: "ok", label: "ok" }]} />
      </div>
      {error && <p className="sc-error" role="alert">{error}</p>}
      <Table
        label="store connections"
        loading={loading}
        rows={data.connections}
        rowKey={(r) => r.id}
        empty={<EmptyState icon="store" title="no store connections" text="Brands connect from Store Connect in their portal." />}
        columns={[
          { key: "brand", label: "brand", render: (r) => r.brand.name },
          { key: "platform", label: "platform", render: (r) => `${NAME[r.platform] || r.platform}${r.connectMethod === "plugin" ? " (plugin)" : ""}` },
          { key: "status", label: "status", render: (r) => <><Pill tone={STATUS[r.status] || "sand"}>{r.status}</Pill>{r.health === "warning" && <> <Pill tone="orange" title="connected, no order event for 7 days">no orders 7d</Pill></>}</> },
          { key: "store", label: "store", render: (r) => r.shopDomain || r.storeUrl || "–" },
          { key: "lastEventAt", label: "last event", render: (r) => when(r.lastEventAt) },
          { key: "lastError", label: "error", render: (r) => r.lastError || (r.rejections ? `${r.rejections} refused` : "–") },
          { key: "act", label: "", render: (r) => <Button size="sm" variant="secondary" onClick={() => view(r)} aria-label={`events of ${r.brand.name}`}>events</Button> },
        ]}
      />
      {open && (
        <Drawer
          open
          onClose={() => setOpen(null)}
          title={`${open.brand.name}: ${NAME[open.connection.platform]}`}
          sub={open.connection.shopDomain || open.connection.storeUrl}
          footer={canDisconnect && open.connection.status !== "disconnected" ? <Button variant="danger" onClick={() => disconnect({ ...open.connection, brand: open.brand })}>force disconnect</Button> : null}
        >
          <Facts rows={[["status", open.connection.status], ["health", open.connection.health], ["last event", when(open.connection.lastEventAt)], ["last code synced", when(open.connection.lastSyncAt)], ["error", open.connection.lastError]]} />
          <h4 style={{ margin: "16px 0 8px" }}>order events (last 50)</h4>
          <Table
            label="order events"
            minWidth={480}
            rows={open.events}
            rowKey={(r) => r.id}
            empty={<EmptyState icon="clock" title="no order events" />}
            columns={[
              { key: "at", label: "time", render: (r) => when(r.at) },
              { key: "orderId", label: "order", render: (r) => <>#{r.orderId}{r.test && <> <Pill tone="sky">test</Pill></>}</> },
              { key: "outcome", label: "outcome" },
              { key: "codes", label: "codes", render: (r) => (r.countedCodes.length ? r.countedCodes.join(", ") : r.codes.join(", ") || "–") },
            ]}
          />
          {open.rejections?.length > 0 && (
            <>
              <h4 style={{ margin: "16px 0 8px" }}>refused requests</h4>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14 }}>{open.rejections.map((x, i) => <li key={i}>{when(x.at)}: {x.reason}</li>)}</ul>
            </>
          )}
        </Drawer>
      )}
    </div>
  );
}
