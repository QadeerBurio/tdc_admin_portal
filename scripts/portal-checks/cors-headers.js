// scripts/portal-checks/cors-headers.js: the request headers the portal itself adds to every API call, allowed by
// every check's mock API.
// Why: since the account suspension work (portal 0567bf4, src/portal/suspension.js) every API request carries
// "X-TDC-Suspension: 1". The checks' mock APIs answer CORS with their own list of allowed headers (authorization,
// content-type, ...); without this header in it, Chrome refuses the preflight and every call fails ("Failed to
// fetch", "blocked by CORS policy"), so the pages render empty. Chrome's CORS checks stay on: only the list grows.
// Loaded by cdp.js (every check that drives Chrome) and by run.js (--require, for every check it starts); once only.
const http = require("http");

const PORTAL_HEADERS = ["x-tdc-suspension"]; // add here when the portal starts sending another header of its own

if (!http.ServerResponse.prototype.__tdcCorsHeaders) {
  const widen = (value) => {
    const list = String(value).split(",").map((x) => x.trim()).filter(Boolean);
    for (const h of PORTAL_HEADERS) if (!list.some((x) => x.toLowerCase() === h)) list.push(h);
    return list.join(",");
  };
  const isAllowHeaders = (name) => String(name).toLowerCase() === "access-control-allow-headers";
  const P = http.ServerResponse.prototype;
  const setHeader = P.setHeader;
  P.setHeader = function (name, value) { return setHeader.call(this, name, isAllowHeaders(name) ? widen(value) : value); };
  const writeHead = P.writeHead;
  P.writeHead = function (status, ...rest) {
    const i = rest.findIndex((x) => x && typeof x === "object" && !Array.isArray(x));
    if (i >= 0) {
      const headers = { ...rest[i] };
      for (const k of Object.keys(headers)) if (isAllowHeaders(k)) headers[k] = widen(headers[k]);
      rest[i] = headers;
    } else if (Array.isArray(rest[rest.length - 1])) {
      const raw = [...rest[rest.length - 1]]; // [name, value, name, value, ...]
      for (let k = 0; k < raw.length; k += 2) if (isAllowHeaders(raw[k])) raw[k + 1] = widen(raw[k + 1]);
      rest[rest.length - 1] = raw;
    }
    return writeHead.call(this, status, ...rest);
  };
  P.__tdcCorsHeaders = true;
}

module.exports = { PORTAL_HEADERS };
