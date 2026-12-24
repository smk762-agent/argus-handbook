# INVARIANTS.md — argus-handbook

What must never happen in this repo, and the check that catches it. Each row names its check, so a failing check
names its row: fix the change, not the check. Add a row with every new check; a rule no check covers stays in
CLAUDE.md until one does. Tests are vitest files under `web/src/`; CI is `.github/workflows/ci.yml`. The Bombadil rows are properties in
`web/bombadil/spec.ts`, checked by the `bombadil` job in every state a random walk reaches (one minute on a PR, 45 minutes a night);
while the PR job is `continue-on-error`, a violation is in its summary, not a red check. The nightly run goes red.

| Never | Enforced by |
|---|---|
| A hand edit to an imported doc (`web/src/content/packages/**`, `web/public/package-docs/**`) or to `web/schema/docs.json`: a byte that no longer matches the record | `npm run docs:check` (`scripts/package-docs.mjs --check`) in `ci.yml`; `packageDocs.test.ts` "matches the committed files (docs:check passes, offline)" |
| An agent or planning file (CLAUDE.md, AGENTS.md, TODO.md, `.claude/`) or a lab notebook on a package's allowlist | `packageDocs.test.ts` "never imports agent, planning or notebook files" |
| The ADR template (`docs/adr/0000-template.md`) imported as a page | `packageDocs.test.ts` "are imported from cortex: the index, then 0001 to 0009 at least, never the template" |
| A published page (hand-written or imported) naming a private, CGNAT or link-local address, a home-directory or host-mount path, a real email address or a denylist term | `docsOpsec.test.ts` "published docs opsec gate"; `packageDocs.test.ts` "pass the opsec gate as rendered"; `npm run docs:check` in `ci.yml` |
| A published image (under `web/src/app`, `web/src/content` or an imported one) whose metadata (EXIF, XMP, comments, text or unknown chunks, UTF-16 included, or bytes after its end) names a private address, a home or host-mount path, an email or a denylist term; or one the parser can't follow passing on what it read, compressed text included | `docsOpsec.test.ts` "published docs opsec gate" and "imageOpsecFindings" ("inflates compressed text in a malformed or truncated image"); `npm run docs:check` in `ci.yml` |
| A file under `web/public` (served verbatim) naming a private address, a home or host-mount path, an email or a denylist term, in its text or its image metadata | `docsOpsec.test.ts` "published docs opsec gate", "include web/public, and every one exists" |
| An SVG (UTF-16 or gzipped included) or a compressed PNG ICC profile hiding such a hit, or an image an SVG embeds as a data URI | `docsOpsec.test.ts` "reads an SVG saved as UTF-16 or gzipped", "reads the images an SVG embeds as data URIs", "reads a PNG's compressed ICC profile" |
| An opsec gate function called with no denylist at all, and passing | `docsOpsec.test.ts` "refuses to run without a denylist" |
| `docs:pull` writing anything when the opsec gate refuses one fetched file | `scripts/package-docs.mjs` (gates every file before writing; "nothing was written") |
| `docs:pull` leaving the imported docs half-written or out of step with `web/schema/docs.json` when a write fails | `packageDocsWrite.test.ts` "leaves the docs and the record as they were when a file can't be written", "puts every swapped directory back when the record can't be written" |
| An opsec denylist hit that echoes the term | `docsOpsec.test.ts` "reports a denylist hit without echoing the term" |
| The opsec gate running in GitHub Actions without the private denylist, except on a fork's or Dependabot's pull request, which gets no secrets | `docsOpsec.test.ts` "refuses to run without the denylist in GitHub Actions", "runs on the built-in patterns alone only when ci.yml says the pull request gets no secrets", "has the private denylist when running in GitHub Actions"; `ciDenylist.test.ts` |
| A local edit to `web/vendor/dh/` | `ci.yml` job `dh-shared` (`vendor/dh/sync-shared.mjs --check`) |
| `web/public/dh-theme.js` differing from `web/vendor/dh/dh-theme.js` | `dhShared.test.ts` "serves the vendored theme script unchanged" |
| An imported page rendered with a `style` attribute, raw HTML, a script or a remote image | `packageDocs.test.ts` "render without a style attribute, raw HTML, a script or a remote image, so the CSP needs nothing new" |
| An image resolved from outside the package's own repo | `packageDocs.test.ts` "never resolves an image outside the package's repo, raw.githubusercontent.com or relative" |
| A route that scrolls sideways at 390 px, logs a console error or trips a CSP violation, in either theme | `scripts/check-overflow.mjs` (`npm run check:overflow`) in `ci.yml` job `static-overflow` |
| An in-site link, from an imported doc or the handbook's own pages, that misses its page or heading | `packageDocs.test.ts` "emit only in-site links that land on a page and a heading", "land on a page and a heading that exist" |
| Another repo's link into the handbook (`web/schema/inbound.json`) that misses its page or heading | `scripts/check-inbound.mjs` (`npm run check:inbound`) in `ci.yml` job `static-overflow` |
| A service in `services.ts` without its page, its `<ServiceFacts id>`, users, official guides or a docs nav entry | `services.test.ts` "has a page, users and official guides", "puts every service in the docs nav" |
| A route on disk missing from the sitemap, or a sitemap robots.txt doesn't name | `sitemap.test.ts` "lists every page once, as its canonical URL with the trailing slash", "is named in robots.txt" |
| robots.txt missing the Content-Signal that search, AI input and AI training may use the docs | `sitemap.test.ts` "declares Content-Signal for search, AI input and AI training" |
| A docs page exported without JSON-LD, or a JSON-LD block whose `<` could close the script tag | `jsonLd.test.ts` "injects one JSON-LD block before </head>, and skips a noindex page", "escapes < in the JSON so a title cannot close the script tag" |
| The Bombadil run leaving the served build for a live site | Bombadil `staysOnTheBuild` (the spec also cancels clicks on off-site links) |
| A page React never takes over in the Bombadil run (then every row below holds for nothing) | Bombadil `pageHydrates` (`web/bombadil/spec.ts`, `ci.yml` job `bombadil`) |
| A heading that shares its id with another element, or an "On this page" entry whose `#anchor` is not on the page, in any state a random walk reaches | Bombadil `headingIdsAreUnique`, `tocAnchorsResolve` |
| A sidebar link marked `aria-current="page"` that is not the link to the current address, a second one, or that link unmarked, once the address and the page shown agree | Bombadil `sidebarMarksTheCurrentPage` |
| A theme toggle whose `aria-pressed` disagrees with the theme on `<html>` a second after a click or navigation, or a `data-theme` that is not the theme shown | Bombadil `themeToggleInStep`, `themeIsLightOrDark` |
| A before/after slider with no variant or two pressed, a value outside 0 to 100 or one its `aria-valuetext` contradicts, or its dialog open without its Enlarge button having been used | Bombadil `compareHasOneVariantPressed`, `compareRangeMatchesItsText`, `compareDialogOpensFromItsButton` |
| A page that scrolls sideways after an interaction or a resize (360 to 1440 px) | Bombadil `noHorizontalScroll` |
| An image that loaded with nothing to show, or a `/packages/...` address reached in the walk that is not a real page | Bombadil `imagesLoad`, `packageLinksLand` |
| A console error, uncaught exception, unhandled rejection or HTTP 4xx/5xx while a browser clicks around the export | Bombadil `noConsoleErrors`, `noUncaughtExceptions`, `noUnhandledPromiseRejections`, `noHttpErrorCodes` |
| A page in the sitemap missing from `/llms.txt` or linked twice, a link there that leaves this site and the landing page, or a list item broken across lines | `llms.test.ts` "links every page in the sitemap once, at its canonical URL", "links nowhere but this site and the landing page", "keeps each list item on one line: a link, then an optional note" |
| CLAUDE.md without the argus-suite block, or this repo's row missing from argus-cortex's SUITE.md | `suite.yml` (argus-ci's suite-check) |
