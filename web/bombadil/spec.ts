// Bombadil specification for the static export (#75).
//
// Bombadil drives a real browser around `out/` at random (clicks, typing,
// scrolling, back/reload and viewport resizes) and checks every property below
// in each state it reaches. CI runs it on every PR through argus-ci's reusable
// bombadil.yml (.github/workflows/ci.yml, job `bombadil`), which serves out/ on
// 127.0.0.1:4173.
//
// The build is `npm run build:bombadil`: the export without scripts/csp.mjs.
// Bombadil rewrites every script to track coverage, the inline ones included,
// so their hashes no longer match the page's CSP, the browser refuses them and
// React never starts: every property then passes on a page nothing can change.
// `pageHydrates` below fails if that happens again. The CSP itself is checked
// by `npm run check:overflow`, on the real build.
//
// Locally, after `npm run build:bombadil`, serve out/ the same way (`/x/` ->
// `x/index.html`, anything missing a 404) and run:
//
//   docker run --rm --network host -v "$PWD":/w -w /w antithesishq/bombadil:0.7.10 \
//     browser test --headless --no-sandbox --exit-on-violation --time-limit 3m \
//     --output-path /w/bombadil-output http://127.0.0.1:4173/ bombadil/spec.ts
//
// (or `npx bombadil browser test …`: the devDependency carries the Linux and
// macOS arm64 binaries; it needs a local Chrome.)
//
// A violation exits 2 and prints a `--reproduce` command; `bombadil browser
// inspect bombadil-output` steps through the trace. Only point this at the
// static export on loopback: it has no backend, and the run needs no secret or network.
//
// Extractors run inside the page, so each one must be self-contained (no
// module-scope helpers) and return JSON.
//
// A state captured in the middle of a page load, a client-side navigation or a
// reflow can show a document whose scripts have not run, or the old page's rail
// beside the new page's article, so a property that such a state can break
// fails only when it is still broken a second later (argus-studio's ADR 0012
// found the same for overflow after a resize).

import { always, eventually, next, now } from "@antithesishq/bombadil";
import { actions, extract, registerCustomAction, weighted } from "@antithesishq/bombadil/browser";
import { defaultActions } from "@antithesishq/bombadil/browser/defaults";
import { lastAction } from "@antithesishq/bombadil/browser/defaults/actions";

// Uncaught exceptions, unhandled rejections, console errors (which include CSP
// violation reports) and HTTP 4xx/5xx: a static export should produce none.
// A link to a page the export doesn't have is a 404 here, when Bombadil
// follows it or Next prefetches it.
export {
  noConsoleErrors,
  noHttpErrorCodes,
  noUncaughtExceptions,
  noUnhandledPromiseRejections,
} from "@antithesishq/bombadil/browser/defaults/properties";

const page = extract((state) => {
  const doc = state.document;
  const root = doc.documentElement;
  const path = state.window.location.pathname;
  const trim = (p: string) => (p.length > 1 ? p.replace(/\/$/, "") : p);

  // Keep the walk on the build. Bombadil only offers links on the origin, but it clicks a
  // point, and after a navigation another link can be under it: without this a run follows the
  // header's and the docs' off-site links to live sites. The first capture of each document
  // (before any action on it) cancels clicks on links that leave the origin; `staysOnTheBuild`
  // below fails if one gets through anyway.
  const guarded = state.window as Window & { __bombadilOffSiteGuard?: boolean };
  if (!guarded.__bombadilOffSiteGuard) {
    guarded.__bombadilOffSiteGuard = true;
    const cancel = (event: Event) => {
      const target = event.target as Element | null;
      const link = target?.closest?.<HTMLAnchorElement>("a[href], area[href]");
      if (link && new URL(link.href, state.window.location.href).origin !== state.window.location.origin) {
        event.preventDefault();
      }
    };
    doc.addEventListener("click", cancel, true);
    doc.addEventListener("auxclick", cancel, true);
  }

  // Headings and the "On this page" rail (DocsToc.tsx).
  const ids = new Map<string, number>();
  for (const el of Array.from(doc.querySelectorAll("[id]"))) ids.set(el.id, (ids.get(el.id) ?? 0) + 1);
  const repeatedHeadingIds = Array.from(doc.querySelectorAll("h1[id], h2[id], h3[id], h4[id], h5[id], h6[id]"))
    .map((el) => el.id)
    .filter((id) => (ids.get(id) ?? 0) > 1);
  const deadTocAnchors = Array.from(doc.querySelectorAll('nav[aria-label="On this page"] a[href^="#"]'))
    .map((a) => a.getAttribute("href") ?? "")
    .filter((href) => {
      let id = href.slice(1);
      try {
        id = decodeURIComponent(id);
      } catch {
        // a malformed escape: look the raw text up
      }
      return id === "" || doc.getElementById(id) === null;
    });

  // The sidebar (DocsSidebar.tsx) is in the page twice: the desktop rail and the phone disclosure.
  // `settled` is false while the address and the page shown (its canonical link) differ: in
  // the middle of a navigation, and after Back is pressed while a click's navigation is still
  // loading, which leaves the address on one page and the content on the other until the
  // next navigation (the router's race, not the sidebar's).
  const canonical = doc.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  const settled = canonical === null || trim(new URL(canonical.href).pathname) === trim(path);
  const sidebars = Array.from(doc.querySelectorAll('nav[aria-label="Documentation"]')).map((nav) => {
    const links = Array.from(nav.querySelectorAll<HTMLAnchorElement>("a[href]"));
    const here = links.filter((a) => trim(new URL(a.href).pathname) === trim(path));
    const current = links.filter((a) => a.getAttribute("aria-current") === "page");
    return {
      here: here.length,
      current: current.length,
      agree: !settled || (here.length === current.length && here.every((a) => current.includes(a))),
    };
  });

  // dh-theme.js owns the theme and every toggle's aria-pressed (pressed = dark).
  const dhTheme = (state.window as Window & { dhTheme?: { effective(): string } }).dhTheme;
  const effective = dhTheme ? dhTheme.effective() : null;
  const themeAttr = root.getAttribute("data-theme");
  const toggles = Array.from(doc.querySelectorAll("[data-dh-theme-toggle]"));

  // ImageCompare.tsx: a <figure> holding the slider, its variant buttons, Enlarge and the dialog.
  const compares = Array.from(doc.querySelectorAll("figure")).filter((figure) => figure.querySelector('input[type="range"]'));
  const enlarge = compares.flatMap((figure) =>
    Array.from(figure.querySelectorAll(":scope > div > button")).filter((button) => !button.hasAttribute("aria-pressed")),
  );
  const badRanges = compares.flatMap((figure) =>
    Array.from(figure.querySelectorAll<HTMLInputElement>('input[type="range"]'))
      .filter((input) => {
        const value = Number(input.value);
        const text = /^(\d+)% .*, (\d+)% /.exec(input.getAttribute("aria-valuetext") ?? "");
        const inRange = input.value !== "" && Number.isInteger(value) && value >= 0 && value <= 100;
        return !inRange || text === null || Number(text[1]) !== value || Number(text[2]) !== 100 - value;
      })
      .map((input) => `${input.value} / ${input.getAttribute("aria-valuetext")}`),
  );

  const images = Array.from(doc.querySelectorAll("img"));
  const article = doc.querySelector("main article");

  // React keeps its handle on a DOM node it has taken over under a `__react…` key.
  const main = doc.querySelector("main");

  return {
    path,
    origin: state.window.location.origin,
    // A tab Chrome has put in the background stops rendering: nothing in it settles.
    visible: doc.visibilityState === "visible",
    hydrated: main !== null && Object.keys(main).some((key) => key.startsWith("__react")),
    overflowX: root.scrollWidth - root.clientWidth,
    repeatedHeadingIds,
    deadTocAnchors,
    sidebars,
    themeAttr,
    effective,
    toggles: toggles.length,
    togglesInStep: toggles.every((button) => button.getAttribute("aria-pressed") === String(effective === "dark")),
    compares: compares.length,
    pressedVariants: compares.map((figure) => figure.querySelectorAll('button[aria-pressed="true"]').length),
    badRanges,
    openDialogs: compares.filter((figure) => figure.querySelector("dialog")?.open).length,
    enlargeLabels: enlarge.map((button) => (button.textContent ?? "").trim()),
    enlargeFocused: enlarge.includes(doc.activeElement as Element),
    // An image that finished loading with nothing to show. One still loading, or a lazy one not
    // yet near the viewport, is `complete: false`.
    brokenImages: images.filter((img) => img.complete && img.naturalWidth === 0).map((img) => img.getAttribute("src") ?? ""),
    // Eager images still on their way; lazy ones wait for a scroll.
    pendingImages: images.filter((img) => !img.complete && img.loading !== "lazy").length,
    // A real page has its article with a title; the server's bare 404 has neither, and the
    // exported not-found page (what Cloudflare Pages serves for a miss) says so in its title.
    loaded: doc.readyState === "complete",
    realPage:
      article !== null && article.querySelector("h1") !== null && !/^Page not found\b/.test(doc.title),
  };
});

const settles = (holds: () => boolean, seconds = 1) =>
  always(
    now(() => page.current.visible && !holds()).implies(
      eventually(() => !page.current.visible || holds()).within(seconds, "seconds"),
    ),
  );

// The run never leaves the served build for a live site.
export const staysOnTheBuild = now(() => {
  const home = page.current.origin;
  return always(() => page.current.origin === home);
});

// React takes the prerendered page over soon after it loads. Without this the sidebar, the
// "On this page" rail and the slider never change, and the properties below hold for nothing.
export const pageHydrates = settles(() => page.current.hydrated, 5);

// remark-heading-ids.mjs and packageDocsRender.ts number a repeated heading, so no heading
// shares its id with another element and each `#anchor` reaches its own.
export const headingIdsAreUnique = always(() => page.current.repeatedHeadingIds.length === 0);

// DocsToc.tsx reads the article's headings after each route change: every entry in the
// "On this page" list points at an element on the page.
export const tocAnchorsResolve = settles(() => page.current.deadTocAnchors.length === 0);

// DocsSidebar.tsx: at most one link is marked `aria-current="page"`, and once the address and
// the page shown agree it is the link to that address. A page the sidebar lists has exactly
// one; a package's sub-page (listed on its package page, not in the sidebar) and the
// not-found page have none.
export const sidebarMarksTheCurrentPage = settles(
  () => page.current.sidebars.length > 0 && page.current.sidebars.every((nav) => nav.agree && nav.current <= 1),
);

// dh-theme.js: exactly one of light or dark is applied. `data-theme` is a stored
// override or unset (follow the system), and a stored override is the theme shown.
export const themeIsLightOrDark = settles(
  () =>
    (page.current.effective === "light" || page.current.effective === "dark") &&
    (page.current.themeAttr === null || page.current.themeAttr === page.current.effective),
);

// Every toggle's aria-pressed follows the theme on <html> (pressed = dark) after every
// click and navigation, including a toggle React mounts later, once dh-theme.js has
// had a moment to see it. Every page has the header's toggle.
export const themeToggleInStep = settles(() => page.current.toggles > 0 && page.current.togglesInStep);

// ImageCompare.tsx: one variant is chosen at a time.
export const compareHasOneVariantPressed = settles(() => page.current.pressedVariants.every((pressed) => pressed === 1));

// The slider (and its copy in the dialog) stays within 0 to 100 and says the same in `aria-valuetext`.
export const compareRangeMatchesItsText = settles(() => page.current.badRanges.length === 0);

// The Enlarge dialog is closed when a page loads, and opens only from its button: a click
// on it, or a key pressed while it has focus.
const openedByEnlarge = (hadFocus: boolean, labels: string[]) => {
  const action = lastAction.current;
  if (action === null || typeof action === "string") return false;
  // The fingerprint's text is `textContent` in the types and `text_content` in the value Bombadil 0.7.10 passes.
  const text = (fingerprint: object) => {
    const fields = fingerprint as { textContent?: string | null; text_content?: string | null };
    return fields.textContent ?? fields.text_content ?? "";
  };
  if ("Click" in action) return labels.includes(text(action.Click.fingerprint));
  if ("DoubleClick" in action) return labels.includes(text(action.DoubleClick.fingerprint));
  return hadFocus && ("PressKey" in action || "TypeText" in action);
};
export const compareDialogOpensFromItsButton = now(() => page.current.openDialogs === 0).and(
  always(() => {
    if (page.current.openDialogs > 0) return true;
    const hadFocus = page.current.enlargeFocused;
    const labels = page.current.enlargeLabels;
    return next(() => page.current.openDialogs === 0 || openedByEnlarge(hadFocus, labels));
  }),
);

// The page never scrolls sideways at the current viewport (check-overflow.mjs covers each
// route once at 390 px; this holds across interactions and resizes).
export const noHorizontalScroll = settles(() => page.current.overflowX <= 1);

// Every image that has loaded has pixels, and an eager one doesn't stay loading.
export const imagesLoad = settles(() => page.current.brokenImages.length === 0).and(
  settles(() => page.current.pendingImages === 0, 5),
);

// A `/packages/...` address Bombadil reaches (by a link, back or forward) is a real page.
// noHttpErrorCodes above catches the 404 itself; this also holds where a host serves its
// not-found page with a 200.
export const packageLinksLand = always(
  () => !page.current.loaded || !page.current.path.startsWith("/packages/") || page.current.realPage,
);

// Bombadil's default actions, an occasional resize between a small phone and a desktop
// (the sidebar is a disclosure below 768 px and the "On this page" rail shows from 1280),
// and an occasional visit to the page with the before/after slider, which a random walk
// from the home page rarely reaches in three minutes. The visit clicks that page's sidebar
// link, so it is a client-side navigation like any other click.
const resize = actions(() => [{ SetViewport: { width: [360, 1440], height: [640, 900] } }]);

const follow = registerCustomAction("follow", async (document: Document, _window: Window, href: string) => {
  document.querySelector<HTMLAnchorElement>(`nav[aria-label="Documentation"] a[href="${href}"]`)?.click();
});
const openCompare = actions(() => [follow("/packages/atlas/")]).when(() => page.current.compares === 0);

export const handbookActions = weighted([
  [92, defaultActions],
  [5, resize],
  [3, openCompare],
]);
