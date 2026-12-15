// Guard for the "Cannot find module 'react-router/dom'" flake (fix/portalnav-flaky).
// Cause: jest-resolve keeps one module-ID cache per worker (key: requiring file + module name), shared by every test
// file that worker runs. A `{ virtual: true }` mock of a package that really exists gets the ID "react-router-dom";
// a plain mock (or none) gets the real path. Whichever test file ran first in the worker fixes the ID that, say,
// PortalNav.js gets, so a later file with the other style registers its mock under an ID nobody asks for: the real
// react-router-dom loads, asks for "react-router/dom" (package exports, which Jest 27 can't read) and the suite fails.
// Rule: a package that is installed is mocked without `virtual: true`. Virtual is only for modules that don't exist.
import fs from "fs";
import path from "path";

const SRC = path.join(__dirname, "..");
const testFiles = () => {
  const out = [];
  const walk = (d) => {
    for (const f of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, f.name);
      if (f.isDirectory()) walk(p);
      else if (/\.test\.js$/.test(f.name)) out.push(p);
    }
  };
  walk(SRC);
  return out;
};

/** the jest.mock("<bare package>", …) calls of one file: [{ name, virtual }] */
export function bareMocks(source) {
  const found = [];
  const re = /jest\.mock\(\s*(["'])([^"'.][^"']*)\1/g;
  let m;
  while ((m = re.exec(source))) {
    let depth = 0;
    let quote = null;
    let j = source.indexOf("(", m.index);
    for (; j < source.length; j++) {
      const c = source[j];
      if (quote) { if (c === "\\") j++; else if (c === quote) quote = null; continue; }
      if (c === '"' || c === "'" || c === "`") { quote = c; continue; }
      if (c === "(") depth++;
      else if (c === ")" && --depth === 0) break;
    }
    const call = source.slice(m.index, j + 1);
    found.push({ name: m[2], virtual: /,\s*\{\s*virtual:\s*true\s*\}\s*\)$/.test(call) });
  }
  return found;
}

const installed = (name) => {
  try { require.resolve(name, { paths: [SRC] }); return true; } catch { return false; }
};

test("bareMocks reads the style of each mock", () => {
  const src = 'jest.mock("a", () => ({ f: (x) => x }));\njest.mock("b", () => ({}), { virtual: true });\njest.mock("./c", () => 1, { virtual: true });';
  expect(bareMocks(src)).toEqual([{ name: "a", virtual: false }, { name: "b", virtual: true }]);
});

test("no test mocks an installed package as virtual (one mock style per package)", () => {
  const bad = [];
  for (const f of testFiles()) {
    for (const { name, virtual } of bareMocks(fs.readFileSync(f, "utf8"))) {
      if (virtual && installed(name)) bad.push(`${path.relative(SRC, f)}: ${name}`);
    }
  }
  expect(bad).toEqual([]);
});
