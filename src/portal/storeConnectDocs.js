// storeConnectDocs.js — the copy-paste developer docs for a custom website (feat/store-connect): sample code (Node,
// PHP, cURL) and a Postman collection, filled with the brand's public key and the API address. The secret is never
// put in them: the samples read it from an environment variable, Postman from a collection variable the brand fills.
// The signature (server: services/storeConnect.js sign()):
//   X-TDC-Signature = hex HMAC-SHA256(secret, "<timestamp>.<METHOD>.<path with query>.<raw body>")
import { API_ORIGIN } from "../config/api";

export const apiBase = () => `${API_ORIGIN}/api/v1/store`;
const pathOf = (base) => new URL(base).pathname.replace(/\/$/, "");

export function nodeSample(key, base = apiBase()) {
  return `// Node 18+: send a paid order that used a tdc code (run it on your server, never in the browser)
const crypto = require("crypto");
const KEY = "${key}";
const SECRET = process.env.TDC_SECRET; // the secret shown once in tdc Store Connect

async function tdc(method, pathAndQuery, payload) {
  const body = payload ? JSON.stringify(payload) : "";
  const ts = Math.floor(Date.now() / 1000).toString();
  const path = "${pathOf(base)}" + pathAndQuery;
  const signature = crypto.createHmac("sha256", SECRET).update(\`\${ts}.\${method}.\${path}.\${body}\`).digest("hex");
  const res = await fetch("${new URL(base).origin}" + path, {
    method,
    headers: { "Content-Type": "application/json", "X-TDC-Key": KEY, "X-TDC-Timestamp": ts, "X-TDC-Signature": signature },
    body: payload ? body : undefined,
  });
  return res.json();
}

// at checkout: is this a valid tdc code? -> { valid, discountPercent, expiresAt }
tdc("GET", "/codes/validate?code=" + encodeURIComponent("TDC1234"));

// after payment: one call per order (sending the same orderId again is safe)
tdc("POST", "/orders", {
  orderId: "1001",
  codes: [{ code: "TDC1234", discount: 250 }],
  total: 1000,          // what the customer paid
  subtotal: 1250,
  currency: "PKR",
  status: "paid",       // paid | completed | pending | cancelled | refunded (refunded after counting: reversed)
  paymentMethod: "card", // "cod" (cash on delivery): counted only when status is "completed"
  test: false,          // true = sandbox: shown in the event log, never counted
});
`;
}

export function phpSample(key, base = apiBase()) {
  return `<?php
// PHP 7.4+: send a paid order that used a tdc code (on your server)
const TDC_KEY = '${key}';
$secret = getenv('TDC_SECRET'); // the secret shown once in tdc Store Connect

function tdc($method, $pathAndQuery, $payload = null) {
    global $secret;
    $body = $payload === null ? '' : json_encode($payload);
    $ts = (string) time();
    $path = '${pathOf(base)}' . $pathAndQuery;
    $sig = hash_hmac('sha256', "$ts.$method.$path.$body", $secret);
    $ch = curl_init('${new URL(base).origin}' . $path);
    curl_setopt_array($ch, [
        CURLOPT_CUSTOMREQUEST => $method,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'X-TDC-Key: ' . TDC_KEY, "X-TDC-Timestamp: $ts", "X-TDC-Signature: $sig"],
        CURLOPT_POSTFIELDS => $payload === null ? null : $body,
    ]);
    $out = curl_exec($ch);
    curl_close($ch);
    return json_decode($out, true);
}

tdc('GET', '/codes/validate?code=' . rawurlencode('TDC1234'));
tdc('POST', '/orders', ['orderId' => '1001', 'codes' => [['code' => 'TDC1234', 'discount' => 250]], 'total' => 1000, 'currency' => 'PKR', 'status' => 'paid']);
`;
}

export function curlSample(key, base = apiBase()) {
  return `# bash: send a test order (TDC_SECRET = the secret shown once in tdc Store Connect)
BODY='{"orderId":"test-1","codes":["TDCTEST"],"total":1000,"currency":"PKR","status":"paid","test":true}'
TS=$(date +%s)
SIG=$(printf '%s' "$TS.POST.${pathOf(base)}/orders.$BODY" | openssl dgst -sha256 -hmac "$TDC_SECRET" -hex | sed 's/^.* //')
curl -sS -X POST "${base}/orders" \\
  -H "Content-Type: application/json" \\
  -H "X-TDC-Key: ${key}" -H "X-TDC-Timestamp: $TS" -H "X-TDC-Signature: $SIG" \\
  --data "$BODY"
`;
}

/** a Postman v2.1 collection: two requests and a pre-request script that signs them (secret: a collection variable) */
export function postmanCollection(key, base = apiBase()) {
  const sign = [
    "const ts = Math.floor(Date.now() / 1000).toString();",
    "const url = pm.request.url;",
    "const path = '/' + url.path.join('/') + (url.query && url.query.count() ? '?' + url.query.toString() : '');",
    "const body = pm.request.body && pm.request.body.raw ? pm.variables.replaceIn(pm.request.body.raw) : '';",
    "const sig = CryptoJS.HmacSHA256(ts + '.' + pm.request.method + '.' + path + '.' + body, pm.collectionVariables.get('tdc_secret')).toString(CryptoJS.enc.Hex);",
    "pm.request.headers.upsert({ key: 'X-TDC-Key', value: pm.collectionVariables.get('tdc_key') });",
    "pm.request.headers.upsert({ key: 'X-TDC-Timestamp', value: ts });",
    "pm.request.headers.upsert({ key: 'X-TDC-Signature', value: sig });",
  ];
  const u = new URL(base);
  const segs = u.pathname.split("/").filter(Boolean);
  return {
    info: { name: "tdc store API", schema: "https://schema.getpostman.com/json/collection/v2.1.0/collection.json", description: "Fill tdc_secret (shown once in tdc Store Connect). Requests are signed by the collection's pre-request script." },
    variable: [{ key: "tdc_key", value: key }, { key: "tdc_secret", value: "" }],
    event: [{ listen: "prerequest", script: { type: "text/javascript", exec: sign } }],
    item: [
      {
        name: "Send a test order",
        request: {
          method: "POST",
          header: [{ key: "Content-Type", value: "application/json" }],
          body: { mode: "raw", raw: JSON.stringify({ orderId: "postman-test-1", codes: ["TDCTEST"], total: 1000, currency: "PKR", status: "paid", test: true }) },
          url: { raw: `${base}/orders`, protocol: u.protocol.replace(":", ""), host: u.hostname.split("."), path: [...segs, "orders"] },
        },
      },
      {
        name: "Check a tdc code",
        request: {
          method: "GET",
          url: { raw: `${base}/codes/validate?code=TDCTEST`, protocol: u.protocol.replace(":", ""), host: u.hostname.split("."), path: [...segs, "codes", "validate"], query: [{ key: "code", value: "TDCTEST" }] },
        },
      },
    ],
  };
}
