// StoreConnect.js — the brand's Store Connect page (feat/store-connect, flag storeConnectV1): one page, a platform
// dropdown (Shopify / WooCommerce / Custom website). Each option: how it works, numbered steps, its connect action.
// Below: the status card (one store per brand: switching platform needs a disconnect first), the store's numbers
// (orders, revenue, AOV, redemptions), the code sync table (created / failed / used, Retry) and the event log.
// Server: routes/brandStore.routes.js. A secret is shown once, right after it is made, and never stored here.
import React, { useCallback, useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import storeConnectApi from "../services/storeConnectApi";
import { nodeSample, phpSample, curlSample, postmanCollection, apiBase } from "../portal/storeConnectDocs";
import { Button, Card, EmptyState, Facts, Field, Input, PageHeader, PageLoading, Pill, Select, StatCard, Table, Tabs, confirmDialog, toast } from "../portal/kit";

const PLATFORMS = [
  ["shopify", "Shopify"],
  ["woocommerce", "WooCommerce"],
  ["custom", "Custom website"],
];
const NAME = Object.fromEntries(PLATFORMS);
const STATUS = {
  connected: ["green", "connected"],
  pending: ["yellow", "waiting"],
  error: ["red", "needs attention"],
};
const CODE_STATUS = { created: ["green", "on your store"], failed: ["red", "failed"], used: ["blue", "used"], not_synced: ["sand", "not synced"] };
const POLL_MS = 5000;
const POLL_FOR_MS = 10 * 60 * 1000;
const when = (d) => (d ? new Date(d).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "–");
const rs = (n) => `rs ${Math.round(Number(n) || 0).toLocaleString("en-US")}`;

function download(name, data, type) {
  const blob = data instanceof Blob ? data : new Blob([data], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
async function copy(text, what) {
  try {
    await navigator.clipboard.writeText(text);
    toast(`${what} copied`);
  } catch {
    toast("copy didn't work: select the text and copy it", "bad");
  }
}

function ShowOnce({ label, value, note }) {
  return (
    <div className="sc-once" role="group" aria-label={label}>
      <Field label={label} hint={note || "shown once: copy it now and keep it somewhere safe"}>
        <div className="sc-copyrow">
          <Input readOnly value={value} aria-label={label} onFocus={(e) => e.target.select()} />
          <Button variant="secondary" onClick={() => copy(value, label)}>copy</Button>
        </div>
      </Field>
    </div>
  );
}

function Steps({ how, steps }) {
  return (
    <>
      <p className="sc-how">{how}</p>
      <ol className="sc-steps">{steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
    </>
  );
}

export default function StoreConnect() {
  const location = useLocation();
  const [state, setState] = useState(null); // GET /brand/store
  const [loadError, setLoadError] = useState("");
  const [platform, setPlatform] = useState("shopify");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState(null); // { message, fallback }
  const [url, setUrl] = useState("");
  const [showPlugin, setShowPlugin] = useState(false);
  const [once, setOnce] = useState(null); // { apiKey?, secret?, connectKey? } (only until the page is left)
  const [events, setEvents] = useState([]);
  const [codes, setCodes] = useState([]);
  const [numbers, setNumbers] = useState(null);
  const [docTab, setDocTab] = useState("node");
  const pollUntil = useRef(0);

  const conn = state?.connection || null;
  const active = conn && conn.status !== "disconnected" ? conn : null;

  const loadSide = useCallback(async () => {
    const [e, c, n] = await Promise.allSettled([storeConnectApi.events(), storeConnectApi.codes(), storeConnectApi.analytics(30)]);
    if (e.status === "fulfilled") setEvents(e.value.events || []);
    if (c.status === "fulfilled") setCodes(c.value.codes || []);
    if (n.status === "fulfilled") setNumbers(n.value);
  }, []);

  const load = useCallback(async ({ quiet = false } = {}) => {
    try {
      const s = await storeConnectApi.status();
      setState(s);
      setLoadError("");
      if (!quiet && s.connection) setPlatform(s.connection.platform);
      if (s.storeConnect) loadSide();
      return s;
    } catch (e) {
      setLoadError(e.message || "couldn't load your store connection");
      return null;
    }
  }, [loadSide]);

  useEffect(() => {
    load().then((s) => {
      // back from WooCommerce's approval page (?store=woocommerce): the keys arrive a moment later
      if (new URLSearchParams(location.search).get("store") === "woocommerce") {
        setPlatform("woocommerce");
        if (s?.connection?.status === "pending") pollUntil.current = Date.now() + 60 * 1000;
      }
    });
  }, [load, location.search]);

  // "waiting for install" (Shopify) / WooCommerce keys on the way: poll the status until connected
  useEffect(() => {
    if (!active || active.status !== "pending" || Date.now() > pollUntil.current) return undefined;
    const t = setTimeout(() => load({ quiet: true }), POLL_MS);
    return () => clearTimeout(t);
  }, [active, load, state]);

  const run = async (name, fn) => {
    setBusy(name);
    setError(null);
    try {
      return await fn();
    } catch (e) {
      setError({ message: e.message, fallback: e.fallback });
      if (e.fallback === "plugin") setShowPlugin(true);
      return null;
    } finally {
      setBusy("");
    }
  };

  if (loadError && !state) return <EmptyState icon="alert" tone="red" title="couldn't load Store Connect" text={loadError} action={<Button onClick={() => load()}>try again</Button>} />;
  if (!state) return <PageLoading />;
  if (!state.storeConnect) {
    return <EmptyState icon="store" title="Store Connect isn't on for your account yet" text="Your online store settings are under settings for now." />;
  }

  const otherConnected = active && active.platform !== platform && active.status !== "pending";
  const [tone, label] = active ? STATUS[active.status] || ["sand", active.status] : ["sand", "not connected"];
  const signedApi = active && (active.platform === "custom" || active.connectMethod === "plugin");

  const installShopify = () => run("shopify", async () => {
    const r = await storeConnectApi.startShopify();
    pollUntil.current = Date.now() + POLL_FOR_MS;
    setState(r);
    window.open(r.installUrl, "_blank", "noopener,noreferrer");
  });
  const connectWoo = () => run("woo", async () => {
    const r = await storeConnectApi.startWoo(url);
    window.location.assign(r.authorizeUrl);
  });
  const startPlugin = () => run("plugin", async () => {
    const r = await storeConnectApi.startPlugin(url);
    setOnce({ connectKey: r.connectKey });
    setState(r);
  });
  const downloadPlugin = () => run("zip", async () => download("tdc-for-woocommerce.zip", await storeConnectApi.pluginZip(), "application/zip"));
  const createKeys = () => run("custom", async () => {
    const r = await storeConnectApi.startCustom(url);
    setOnce({ apiKey: r.apiKey, secret: r.secret });
    setState(r);
  });
  const rotate = async () => {
    if (!(await confirmDialog("Make a new secret? The old one stops working at once.", { confirmLabel: "new secret" }))) return;
    run("rotate", async () => {
      const r = await storeConnectApi.rotate();
      setOnce(r.connectKey ? { connectKey: r.connectKey } : { apiKey: r.connection?.apiKey, secret: r.secret });
      setState(r);
      toast("new secret made: the old one stopped working");
    });
  };
  const sendTest = () => run("test", async () => {
    const r = await storeConnectApi.testEvent();
    toast(r.message || "test order sent");
    await loadSide();
  });
  const retry = (row) => run(`retry-${row.id}`, async () => {
    const r = await storeConnectApi.retryCode(row.id);
    toast(r.message || "code created");
    await load({ quiet: true });
  });
  const disconnect = async () => {
    if (!(await confirmDialog(`Disconnect your ${NAME[active.platform]} store from tdc? New student codes won't be created there.`, { confirmLabel: "disconnect" }))) return;
    run("disconnect", async () => {
      const r = await storeConnectApi.disconnect();
      setOnce(null);
      setState({ ...state, ...r, connection: null });
      toast(r.message || "disconnected");
      loadSide();
    });
  };

  const urlField = (placeholder) => (
    <Field label="store address" htmlFor="sc-url">
      <Input id="sc-url" type="url" inputMode="url" placeholder={placeholder} value={url} onChange={(e) => setUrl(e.target.value)} />
    </Field>
  );

  let panel = null;
  if (platform === "shopify") {
    panel = (
      <>
        <Steps
          how="You install the tdc app on Shopify and link it to this tdc account. Student codes are then created on your store, and orders that use them show up here."
          steps={["Install the tdc app on your Shopify store.", "In the app, sign in with your tdc email and password, and confirm your store.", "Come back here: it shows Connected with your shop."]}
        />
        {state.shopifyInstallUrl ? (
          <Button icon="external" loading={busy === "shopify"} disabled={!!otherConnected || (active?.platform === "shopify" && active.status === "connected")} onClick={installShopify}>install tdc app</Button>
        ) : (
          <p className="sc-note" role="note">Shopify app pending approval. The install button appears here once Shopify approves the tdc app.</p>
        )}
        {active?.platform === "shopify" && active.status === "pending" && <p className="sc-wait" role="status">Waiting for install… this page checks every few seconds.</p>}
      </>
    );
  } else if (platform === "woocommerce") {
    panel = (
      <>
        <Steps
          how="WooCommerce asks you to approve tdc in your WordPress admin. Student codes then become single-use coupons on your store, and paid orders that use them show up here."
          steps={["Enter your store address (https).", "Approve tdc on the WooCommerce page that opens.", "You come back here, connected."]}
        />
        {!active?.connectMethod || active.connectMethod !== "plugin" ? (
          <div className="sc-form">
            {urlField("https://yourstore.com")}
            <Button loading={busy === "woo"} disabled={!url || !!otherConnected || (active?.platform === "woocommerce" && active.status !== "pending")} onClick={connectWoo}>connect WooCommerce</Button>
          </div>
        ) : null}
        {/* the WordPress plugin path: only with storeConnectWooPlugin (server: status.wooPlugin) */}
        {state.wooPlugin && (
          <button type="button" className="sc-link" aria-expanded={showPlugin} onClick={() => setShowPlugin((v) => !v)}>
            {showPlugin ? "hide the plugin option" : "can't connect? use the tdc plugin instead"}
          </button>
        )}
        {state.wooPlugin && showPlugin && (
          <div className="sc-sub">
            <Steps
              how="For stores WooCommerce can't reach (plain permalinks, a security plugin, no HTTPS): a small WordPress plugin checks tdc codes at checkout and tells tdc about each order that uses one."
              steps={["Get your Connect Key (shown once).", "Download the plugin, then in WordPress: Plugins > Add New > Upload.", "WooCommerce > tdc: paste the key and send a test order."]}
            />
            <div className="sc-form">
              {!active && urlField("https://yourstore.com")}
              <Button loading={busy === "plugin"} disabled={(!url && !active) || !!otherConnected || !!active} onClick={startPlugin}>get Connect Key</Button>
              <Button variant="secondary" icon="download" loading={busy === "zip"} onClick={downloadPlugin}>download plugin</Button>
            </div>
          </div>
        )}
      </>
    );
  } else {
    const key = active?.platform === "custom" ? active.apiKey : once?.apiKey || "";
    panel = (
      <>
        <Steps
          how="Your website checks tdc codes at checkout and sends us paid orders, signed with your secret. Your developer copies the code below."
          steps={["Create your keys (the secret is shown once).", "Add the code below to your checkout and order confirmation.", "Send a test event: this page shows Connected."]}
        />
        {!active && (
          <div className="sc-form">
            <Field label="website (optional)" htmlFor="sc-url"><Input id="sc-url" type="url" placeholder="https://yourshop.com" value={url} onChange={(e) => setUrl(e.target.value)} /></Field>
            <Button loading={busy === "custom"} disabled={!!otherConnected} onClick={createKeys}>create keys</Button>
          </div>
        )}
        {key && (
          <div className="sc-docs">
            <h4>developer docs</h4>
            <p className="sc-small">API: <code>{apiBase()}</code>. Sign each request: <code>X-TDC-Key</code>, <code>X-TDC-Timestamp</code> (unix seconds, within 5 minutes), <code>X-TDC-Signature</code> = hex HMAC-SHA256 of <code>timestamp.METHOD.path.body</code> with your secret. Sending the same <code>orderId</code> again is safe. <code>"test": true</code> orders are never counted. Cash on delivery (<code>"paymentMethod": "cod"</code>) counts when you send <code>"status": "completed"</code>; a refund after that reverses the sale.</p>
            <Tabs label="sample code" value={docTab} onChange={setDocTab} tabs={[{ id: "node", label: "Node" }, { id: "php", label: "PHP" }, { id: "curl", label: "cURL" }]} />
            <pre className="sc-code" tabIndex={0} aria-label={`${docTab} sample`}>{docTab === "node" ? nodeSample(key) : docTab === "php" ? phpSample(key) : curlSample(key)}</pre>
            <div className="sc-form">
              <Button variant="secondary" icon="copy" onClick={() => copy(docTab === "node" ? nodeSample(key) : docTab === "php" ? phpSample(key) : curlSample(key), "sample")}>copy code</Button>
              <Button variant="secondary" icon="download" onClick={() => download("tdc-store-api.postman_collection.json", JSON.stringify(postmanCollection(key), null, 2), "application/json")}>download Postman collection</Button>
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <div className="sc-page" data-screen="store-connect">
      <PageHeader title="store connect" sub="Connect your online store so student codes work at checkout and you see what tdc brings in." />

      <Card title="your platform" icon="store" tone="orange">
        <Field label="platform" htmlFor="sc-platform">
          <Select id="sc-platform" value={platform} onChange={(e) => { setPlatform(e.target.value); setError(null); setShowPlugin(false); }}>
            {PLATFORMS.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </Select>
        </Field>
        {otherConnected && <p className="sc-note" role="note">Your {NAME[active.platform]} store is connected. To switch platform, disconnect it first.</p>}
        {panel}
        {error && (
          <p className="sc-error" role="alert">{error.message}</p>
        )}
        {once?.secret && <ShowOnce label="secret" value={once.secret} />}
        {once?.apiKey && <ShowOnce label="public key" value={once.apiKey} note="not secret: it goes with every request" />}
        {once?.connectKey && <ShowOnce label="Connect Key" value={once.connectKey} note="shown once: paste it in WordPress > WooCommerce > tdc" />}
      </Card>

      <Card title="status" icon="link" tone="sky" action={<Pill tone={tone} dot>{label}</Pill>}>
        {active ? (
          <>
            <Facts
              rows={[
                ["platform", `${NAME[active.platform]}${active.connectMethod === "plugin" ? " (plugin)" : ""}`],
                ["store", active.shopDomain || active.storeUrl],
                ["last order event", when(active.lastEventAt)],
                ["last code synced", when(active.lastSyncAt)],
                ["connected since", when(active.connectedAt)],
                ...(signedApi ? [["public key", active.apiKey]] : []),
              ]}
            />
            {active.health === "warning" && <p className="sc-note" role="note">No orders from your store for 7 days. If you had tdc orders, send a test event to check the connection.</p>}
            {active.lastError && <p className="sc-error" role="alert">{active.lastError}</p>}
            <div className="sc-form">
              <Button variant="secondary" loading={busy === "test"} onClick={sendTest}>send test event</Button>
              {signedApi && <Button variant="secondary" loading={busy === "rotate"} onClick={rotate}>new secret</Button>}
              <Button variant="danger" loading={busy === "disconnect"} onClick={disconnect}>disconnect</Button>
            </div>
          </>
        ) : (
          <p className="sc-small">No store connected. Pick your platform above.</p>
        )}
      </Card>

      {numbers && (
        <section className="sc-stats" aria-label="last 30 days from your store">
          <StatCard label="orders (30 days)" value={numbers.orders} icon="receipt" tone="blue" />
          <StatCard label="revenue" value={rs(numbers.revenue)} icon="coin" tone="green" />
          <StatCard label="average order" value={rs(numbers.aov)} icon="chart" tone="purple" />
          <StatCard label="redemptions" value={numbers.redemptions} icon="ticket" tone="orange" />
        </section>
      )}

      <Card title="student codes on your store" icon="ticket" tone="orange">
        {state.failedCodes > 0 && <p className="sc-error" role="alert">{state.failedCodes} code{state.failedCodes === 1 ? "" : "s"} couldn't be created on your store. Check the connection, then retry.</p>}
        <Table
          label="code sync"
          minWidth={560}
          rows={codes}
          rowKey={(r) => r.id}
          empty={<EmptyState icon="ticket" title="no codes yet" text="Codes appear here when students get one for your online offers." />}
          columns={[
            { key: "code", label: "tdc code", render: (r) => <code>{r.code}</code> },
            { key: "offerTitle", label: "offer" },
            { key: "status", label: "store", render: (r) => { const [t, l] = CODE_STATUS[r.status] || ["sand", r.status]; return <Pill tone={t}>{l}</Pill>; } },
            { key: "createdAt", label: "made", render: (r) => when(r.createdAt) },
            { key: "act", label: "", render: (r) => (r.canRetry ? <Button size="sm" variant="secondary" loading={busy === `retry-${r.id}`} onClick={() => retry(r)} aria-label={`retry ${r.code}`}>retry</Button> : null) },
          ]}
        />
      </Card>

      <Card title="event log" icon="clock" tone="purple" action={<Button size="sm" variant="secondary" icon="refresh" onClick={loadSide}>refresh</Button>}>
        <Table
          label="event log"
          minWidth={560}
          rows={events}
          rowKey={(r) => r.id}
          empty={<EmptyState icon="clock" title="no events yet" text="Orders your store sends us appear here (the last 20)." />}
          columns={[
            { key: "at", label: "time", render: (r) => when(r.at) },
            { key: "orderId", label: "order", render: (r) => (r.kind === "refused" ? "–" : <>#{r.orderId}{r.test && <> <Pill tone="sky">test</Pill></>}</>) },
            { key: "status", label: "status", render: (r) => <Pill tone={r.status === "rejected" ? "red" : "green"}>{r.status}</Pill> },
            { key: "detail", label: "details", render: (r) => (r.kind === "refused" ? r.reason : `${r.outcome}${r.countedCodes?.length ? `: ${r.countedCodes.join(", ")}` : ""}`) },
          ]}
        />
      </Card>
    </div>
  );
}
