#!/usr/bin/env node
// Regression guard for the static export: no route may scroll sideways
// on a phone. Serves `out/` (from `npm run build`) on a local port,
// opens every exported route at 390x844 in headless Chromium and fails if
// `document.documentElement.scrollWidth > innerWidth`. It also fails on
// console errors and CSP violations, which the static build's hash CSP
// (scripts/csp.mjs) turns into silent breakage otherwise.
//
// The shared theme script (public/dh-theme.js, a plain blocking <script src> in
// <head>) is checked on every route too: it must have run (a CSP that blocks it
// fails here, not just as a console line), the toggle must flip the scheme and
// its aria-pressed, and a saved `dh-theme` cookie must be on <html> before
// <body> is parsed, i.e. before the first paint (no flash of the wrong theme).
// Since dh-shared 1.2 the script also keeps aria-pressed in step on toggles
// mounted by a client-side navigation, so that is checked after a navigation too.
//
// Ported from argus-studio's frontend/scripts/check-overflow.mjs, without its
// family-strip check (the handbook has no demo strip: it is docs, not a demo).
//
// Playwright is not a dependency of the app. CI installs it on the fly:
//   npm i --no-save playwright@1.65.0 && npx playwright install --with-deps chromium
// Locally, PLAYWRIGHT_MODULE=/path/to/node_modules/playwright and
// CHROME=/path/to/chrome point it at an existing install.
//
// Usage: node scripts/check-overflow.mjs [outDir] [--width=390] [--jobs=8]

import { createServer } from "node:http";
import { createRequire } from "node:module";
import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";

import { servedPath } from "./served-path.mjs";

const args = process.argv.slice(2);
const outDir = path.resolve(args.find((a) => !a.startsWith("--")) ?? "out");
const width = Number(args.find((a) => a.startsWith("--width="))?.split("=")[1] ?? 390);
const jobs = Number(args.find((a) => a.startsWith("--jobs="))?.split("=")[1] ?? 8);
if (!Number.isInteger(jobs) || jobs < 1) throw new Error("--jobs takes a whole number, 1 or more");

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".txt": "text/plain",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

/** Every exported page: each `index.html` under outDir, as a route path. */
async function routes(dir, prefix = "/") {
  const found = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (entry.name.startsWith("_")) continue; // _next, _not-found
      found.push(...(await routes(path.join(dir, entry.name), `${prefix}${entry.name}/`)));
    } else if (entry.name === "index.html") {
      found.push(prefix); // trailing slash, as the export (trailingSlash) and Pages serve it
    }
  }
  return found.sort();
}

async function resolveFile(urlPath) {
  const file = servedPath(outDir, urlPath);
  if (file === null) return null;
  for (const candidate of [file, path.join(file, "index.html"), `${file}.html`]) {
    try {
      if ((await stat(candidate)).isFile()) return candidate;
    } catch {
      // try the next form
    }
  }
  return null;
}

/** dh-theme.js ran, and its toggle flips the scheme and aria-pressed both ways. */
async function checkTheme(page, scheme) {
  const out = [];
  const state = () =>
    page.evaluate(() => ({
      api: typeof window.dhTheme === "object",
      dark:
        (document.documentElement.dataset.theme ||
          (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")) === "dark",
      pressed: document.querySelector("[data-dh-theme-toggle]")?.getAttribute("aria-pressed") ?? null,
    }));
  const before = await state();
  if (!before.api) return ["theme: dh-theme.js did not run (blocked, or not in <head>?)"];
  if (before.dark !== (scheme === "dark")) out.push(`theme: ${scheme} system scheme rendered as ${before.dark ? "dark" : "light"}`);
  if (before.pressed !== String(before.dark)) out.push(`theme: toggle aria-pressed=${before.pressed} on a ${before.dark ? "dark" : "light"} page`);
  for (let i = 0; i < 2; i++) {
    const prev = await state();
    await page.locator("[data-dh-theme-toggle]").first().click();
    const next = await state();
    if (next.dark === prev.dark) out.push("theme: the toggle did not change the scheme");
    if (next.pressed !== String(next.dark)) out.push(`theme: aria-pressed=${next.pressed} after toggling to ${next.dark ? "dark" : "light"}`);
  }
  return out;
}

/**
 * After a client-side navigation (a Next <Link> in the header), the toggle still
 * reports the scheme: dh-theme.js presses toggles that React mounts later.
 */
async function checkNavigation(page, route) {
  const target = await page.evaluate((here) => {
    const a = [...document.querySelectorAll('header a[href^="/"]')].find((x) => x.getAttribute("href") !== here && x.getAttribute("href") !== here.replace(/\/$/, ""));
    return a?.getAttribute("href") ?? null;
  }, route);
  if (!target) return ["navigation: no internal header link to follow"];
  // A marker on the window survives a client-side navigation and is gone after a
  // full document load, whatever the two URLs are.
  await page.evaluate(() => {
    window.dhTheme.set("dark");
    window.__dhClientNav = true;
  });
  await page.locator(`header a[href="${target}"]`).first().click();
  await page.waitForURL((u) => u.pathname.replace(/\/$/, "") === target.replace(/\/$/, ""));
  await page.waitForTimeout(300);
  const r = await page.evaluate(() => ({
    full: window.__dhClientNav !== true,
    pressed: [...document.querySelectorAll("[data-dh-theme-toggle]")].map((b) => b.getAttribute("aria-pressed")),
    theme: document.documentElement.dataset.theme ?? null,
  }));
  const out = [];
  if (r.full) out.push(`navigation: ${target} was a full page load, not a client-side navigation`);
  if (r.theme !== "dark") out.push(`navigation: data-theme=${r.theme} after a client-side navigation to ${target}`);
  if (!r.pressed.length || r.pressed.some((p) => p !== "true")) out.push(`navigation: toggle aria-pressed=[${r.pressed}] on a dark page after navigating to ${target}`);
  await page.evaluate(() => window.dhTheme.set(null));
  return out;
}

const server = createServer(async (req, res) => {
  // A handler that throws must answer, not reject: an unhandled rejection would end the whole check.
  try {
    const file = await resolveFile(req.url ?? "/");
    if (!file) {
      res.writeHead(404).end("not found");
      return;
    }
    const body = await readFile(file);
    res.writeHead(200, { "content-type": TYPES[path.extname(file)] ?? "application/octet-stream" });
    res.end(body);
  } catch (err) {
    if (!res.headersSent) res.writeHead(500);
    res.end(String(err));
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const base = `http://127.0.0.1:${server.address().port}`;

// /404/ is the not-found page, not a route; data folders (package-docs/) hold no index.html.
const pages = (await routes(outDir)).filter((r) => r !== "/404/");
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const failures = [];
try {
  // Most of a visit is waiting for the network to go idle, so several run at once. Each worker keeps its own
  // context: the theme check writes the dh-theme cookie, which pages of one context share.
  for (const scheme of ["light", "dark"]) {
    const found = pages.map(() => []); // by route, so the report reads in route order however the visits finish
    let next = 0;
    const visit = async () => {
      const context = await browser.newContext({ viewport: { width, height: 844 }, colorScheme: scheme });
      while (next < pages.length) {
        const at = next++;
        const route = pages[at];
        const page = await context.newPage();
        const problems = [];
        page.on("console", (m) => m.type() === "error" && problems.push(`console: ${m.text()}`));
        page.on("pageerror", (e) => problems.push(`pageerror: ${e.message}`));
        await page.addInitScript(() => {
          document.addEventListener("securitypolicyviolation", (e) =>
            console.error(`CSP violation: ${e.violatedDirective} ${e.blockedURI}`),
          );
        });
        await page.goto(`${base}${route}`, { waitUntil: "networkidle" });
        const { sw, iw } = await page.evaluate(() => ({
          sw: document.documentElement.scrollWidth,
          iw: window.innerWidth,
        }));
        if (sw > iw) problems.push(`scrolls sideways: scrollWidth ${sw} > innerWidth ${iw}`);
        problems.push(...(await checkTheme(page, scheme)));
        console.log(`${problems.length ? "FAIL" : "ok  "} ${scheme.padEnd(5)} ${route} (${sw}/${iw})`);
        found[at] = problems.map((p) => `${scheme} ${route}: ${p}`);
        await page.close();
      }
      await context.close();
    };
    await Promise.all(Array.from({ length: Math.min(jobs, pages.length) }, visit));
    failures.push(...found.flat());
  }
  // Client-side navigation keeps the toggle in step (light system, so "dark" is an override).
  {
    const context = await browser.newContext({ viewport: { width: 1280, height: 844 }, colorScheme: "light" });
    const page = await context.newPage();
    page.on("pageerror", (e) => failures.push(`navigation: pageerror ${e.message}`));
    await page.goto(`${base}${pages[0]}`, { waitUntil: "networkidle" });
    const problems = await checkNavigation(page, pages[0]);
    console.log(`${problems.length ? "FAIL" : "ok  "} toggle aria-pressed after a client-side navigation`);
    failures.push(...problems);
    await context.close();
  }
  // A saved choice (the cookie dh-theme.js writes) must be on <html> before <body>
  // exists: that is what "no flash" means. Opposite of the system scheme, so a
  // pass can't come from the media query alone.
  for (const [scheme, saved] of [["light", "dark"], ["dark", "light"]]) {
    const context = await browser.newContext({ viewport: { width, height: 844 }, colorScheme: scheme });
    await context.addCookies([{ name: "dh-theme", value: saved, url: base }]);
    const page = await context.newPage();
    await page.addInitScript(() => {
      // Init scripts run before <html> exists, so watch the document itself.
      new MutationObserver((_, obs) => {
        if (!document.body) return;
        window.__themeAtBody = document.documentElement.dataset.theme ?? null;
        obs.disconnect();
      }).observe(document, { childList: true, subtree: true });
    });
    await page.goto(`${base}${pages[0]}`, { waitUntil: "load" });
    const atBody = await page.evaluate(() => window.__themeAtBody);
    const ok = atBody === saved;
    console.log(`${ok ? "ok  " : "FAIL"} cookie ${saved} on a ${scheme} system: data-theme=${atBody} before <body>`);
    if (!ok) failures.push(`cookie dh-theme=${saved}: data-theme was ${atBody} when <body> was parsed (flash of the wrong theme)`);
    await context.close();
  }
} finally {
  await browser.close();
  server.close();
}

if (failures.length) {
  console.error(`\n${failures.length} problem(s) at ${width}px:\n${failures.map((f) => `  - ${f}`).join("\n")}`);
  process.exit(1);
}
console.log(
  `\nAll ${pages.length} routes fit ${width}px in both schemes, with no console errors or CSP violations; the theme script runs, toggles, applies a saved choice before first paint and keeps the toggle in step after a client-side navigation.`,
);
