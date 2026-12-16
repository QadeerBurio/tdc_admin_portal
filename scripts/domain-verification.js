// scripts/domain-verification.js (runs after every build: "postbuild" in package.json; feat/privacy-meta-pixel)
// Meta domain verification for gettdc.pk. The owner's choice is a DNS TXT record (no code); this is the fallback:
// when the Vercel environment variable REACT_APP_META_DOMAIN_VERIFICATION is set, its value goes into
//   <meta name="facebook-domain-verification" content="…">
// in build/index.html (Meta's crawler doesn't run JavaScript, so it has to be in the HTML). Unset or empty: no tag at
// all. Never in the repo; this script never prints the value. A value that isn't a plain token is refused (no tag).
const fs = require("fs");
const path = require("path");

const TAG = "facebook-domain-verification";
const VALID = /^[A-Za-z0-9_-]{8,128}$/;

/** the HTML with the tag added (once, in <head>), or unchanged; { html, added, reason } */
function addTag(html, value) {
  const v = String(value || "").trim();
  if (!v) return { html, added: false, reason: "not set" };
  if (!VALID.test(v)) return { html, added: false, reason: "not a plain token" };
  if (html.includes(`name="${TAG}"`)) return { html, added: false, reason: "already there" };
  if (!html.includes("</head>")) return { html, added: false, reason: "no </head>" };
  return { html: html.replace("</head>", `<meta name="${TAG}" content="${v}" /></head>`), added: true, reason: "added" };
}

if (require.main === module) {
  const file = path.join(__dirname, "..", "build", "index.html");
  if (!fs.existsSync(file)) {
    console.log("[domain-verification] no build/index.html: nothing to do");
  } else {
    const r = addTag(fs.readFileSync(file, "utf8"), process.env.REACT_APP_META_DOMAIN_VERIFICATION);
    if (r.added) fs.writeFileSync(file, r.html);
    console.log(`[domain-verification] Meta domain verification tag: ${r.added ? "added" : `none (${r.reason})`}`);
  }
}

module.exports = { addTag, TAG };
