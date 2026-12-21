# CLAUDE.md — argus-handbook

Guidance for AI agents working in this repo. This file holds only what no check catches. What a check enforces is in
[INVARIANTS.md](INVARIANTS.md): a failing test or CI job there names its row. How a part works is in its module's
header comment. Human-facing usage is in [README.md](README.md).

## What this is

The **public docs site for the Argus suite** at https://docs.dragonhound.dev (Cloudflare Pages project
`argus-handbook`): a Next.js **static export** in `web/`, every page prerendered to `web/out/`. It holds the pages
that cover the whole suite; Studio keeps only its captioning concept pages (`/docs/captioning/*`) and links here.

- `/`: what the suite is. `/setup/…`: hand-written setup pages, one per external service under
  `/setup/services/<id>`. `/packages/…`: each package's README, `docs/*.md` and ADRs, imported from its `dev` branch.
- `/wiki/` is **reserved** for the DeepWiki export (ai-code-auditor#8, section 3), built from the private
  `smk762/argus-docs` bundle. Don't put other pages under `/wiki/`. Never push to `smk762/argus-docs` or change it
  from here.
- Imported docs live in `web/src/content/packages/<short>/` and `web/public/package-docs/<short>/`, recorded in
  `web/schema/docs.json`; `web/vendor/dh/` is the vendored Dragonhound shared layer.

## Argus suite
<!-- argus-suite: keep this block; argus-ci checks for it -->
This repo is part of the Argus suite. The suite map below lists every sibling and what it owns; check it before
building something a sibling may already do. **On every release, update this repo's row and capabilities in
argus-cortex's SUITE.md** (a PR to argus-cortex in the same release).

@../argus-core/SUITE.md

Not checked out? Read https://github.com/smk762/argus-cortex/blob/dev/SUITE.md

## Commands

```bash
# from web/
npm ci
npm run dev            # next dev on :3000
npm run build          # static export to out/, then scripts/jsonld.mjs (JSON-LD) and scripts/csp.mjs (per-page CSP + out/_headers)
npm run lint           # eslint
npm run typecheck      # tsc --noEmit
npm test               # vitest: registries, renderer, links and anchors, opsec gate
npm run docs:check     # offline: the imported docs match schema/docs.json and pass opsec
npm run docs:pull      # network: re-import every package at its dev HEAD (or: npm run docs:pull -- lens)
npm run docs:links     # network: every external link on the handbook's own pages answers
npm run check:inbound  # after build: other repos' links (schema/inbound.json) land
npm run check:overflow # after build: every route at 390 px, both themes, no console/CSP errors (needs Playwright)
npm run build:bombadil # the export without the CSP, for the Bombadil run only (web/bombadil/spec.ts says how to run it)

# from the repo root
node web/vendor/dh/sync-shared.mjs --check . --against https://dragonhound.dev/brand/v1/manifest.json --allow-outdated
```

`node`/`npm` may not be on the host's PATH. Run them in docker with a named volume over `node_modules`, e.g. from `web/`: `docker run --rm -e HOME=/tmp -v "$PWD":/app -v handbook-nm:/app/node_modules -w /app node:22.23.4-alpine sh -c "npm ci && npm test"`. Files docker writes are root-owned: `docker run --rm -v "$PWD":/app alpine chown -R $(id -u):$(id -g) /app` before git. `docs:pull` needs git (`apk add git` in alpine). The overflow check runs in `mcr.microsoft.com/playwright:v1.65.0-noble` with `npm i --no-save playwright@1.65.0` and `PLAYWRIGHT_MODULE=<that>/node_modules/playwright`.

## Conventions & gotchas

- **Imported docs are fixed upstream.** A wrong or stale page is fixed in the package's `dev` branch and pulled
  again (the daily `docs-drift.yml` does that). To add or drop a page, change the package's allowlist in
  `scripts/package-docs-lib.mjs` and pull.
- **Opsec: refuse, never redact.** On a gate hit, fix the source (upstream for a package doc), or list the file under
  `held` for that package so its page links it on GitHub. Never paper over a hit by editing the copy here. The
  denylist (`DOCS_OPSEC_DENYLIST`) is a CI secret: never commit it or echo a term.
- **Host placeholders.** Write hosts as `<GPU_HOST>`, `<LAN_HOST>` or `<AGENT_HOST>`, and paths as container paths
  (`/data/…`, `/models`). Loopback, compose service names, RFC 5737 addresses and RFC 2606 domains are fine.
- **Static export only** (`output: "export"`). No server build, route handlers, middleware,
  `headers()`/`redirects()` in next.config, or runtime config. Redirects go in `public/_redirects`, headers in
  `scripts/csp.mjs`'s `HEADERS` (written to `out/_headers`).
- **CSP is generated at build time** (`scripts/csp.mjs`), with no third-party origins. The only script we add is the
  external theme script. No `dangerouslySetInnerHTML`, no `rehype-raw`, no inline `<script>`, no remote images.
  JSON-LD is written into the exported HTML by `scripts/jsonld.mjs` after `next build` (data, not a running script);
  `csp.mjs` then hashes that block with the rest.
- **Links.** Internal routes have no `/docs` prefix. Studio's tools and captioning pages are absolute
  `https://studio.dragonhound.dev/…` links. Off-site links go through `ExternalLink`.
- **A new service page**: an entry in `src/content/services.ts`, then `src/app/setup/services/<id>/page.mdx` with
  `pageMetadata` and `<ServiceFacts id="<id>" />`.
- **Theme.** `globals.css` overrides only the accent and the stage inks; text on a tint uses the `-ink` colour. React
  never writes the theme: `dh-theme.js` owns it.
- **Never edit `web/vendor/dh/`.** Enforced by: `ci.yml` job `dh-shared` (`vendor/dh/sync-shared.mjs --check`).
  Fixes go upstream to dragonhound-site's `shared/`; re-sync with its
  `sync-shared.mjs <this repo> --dest web/vendor/dh`, then re-copy `dh-theme.js` to `web/public/`.
- **The React Compiler lint rules are on.** A `set-state-in-effect` suppression is fine for an effect that only reads
  the DOM, with the reason beside it.
- **Modern Web Guidance.** Use Chrome's [modern-web-guidance](https://github.com/GoogleChrome/modern-web-guidance)
  skill (enabled in `.claude/settings.json`): search it before writing UI, CSS or browser-API code in `web/`.

## Deploy and release

How and where it deploys is in `deploy.yml`'s header. The custom domain is attached to the Pages project by hand,
once. Don't create or change Cloudflare resources or secrets from an agent session. Before tagging a release, move the
entries in `CHANGELOG.md` into a dated section, bump `web/package.json` (and the two root `version` fields in
`web/package-lock.json`), and update this repo's row in argus-cortex's SUITE.md if the release changed what the site
covers.

## Branches

`dev` is the default branch and the base for every PR. The one exception is a PR stacked on another open PR into `dev`: it targets that PR's branch, then is retargeted to `dev` once its parent merges. Never open a PR against `main`, and never push to it from an agent session. The one push `main` takes is the release fast-forward: a maintainer, never an agent, runs `git push origin origin/dev:main` (a plain fast-forward, never `--force`), so it stays an ancestor of `dev`. A branch cut from `main` must be rebased or merged onto `origin/dev`, never the other way round. `dev` deploys staging; production deploys from a `v*` release tag (`deploy.yml`).
