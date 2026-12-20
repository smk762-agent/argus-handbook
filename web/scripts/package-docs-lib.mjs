// The registry and pure helpers behind /packages (from argus-studio#170), shared
// by scripts/package-docs.mjs (the import) and src/lib/packageDocs.ts (the
// render), so a route, title or image path is worked out one way only. No I/O.
import { posix } from "node:path";

/**
 * The packages, in the order the docs nav lists them, each with its allowlist:
 * the README, the `docs/*.md` pages, and a top-level design doc where the
 * package keeps one there instead. Never agent or planning files (CLAUDE.md,
 * AGENTS.md, TODO.md, anything under .claude) and never lab notebooks.
 *
 * `held` lists files that belong on the allowlist but fail the opsec gate at
 * the recorded commit. They are not imported (the package page says so and
 * links them on GitHub); `docs:pull` still gates them and says when one passes,
 * so it can move back to `docs` once the fix lands in the package's dev branch.
 *
 * `pypi: false` marks a package that isn't published on PyPI, so its page links
 * no PyPI project (one would 404).
 *
 * @typedef {{ short: string, package: string, repo: string, docs: string[], held?: string[], titles?: Record<string, string>, pypi?: false }} PackageEntry
 * @type {PackageEntry[]}
 */
export const PACKAGES = [
  {
    short: "lens",
    package: "argus-lens",
    repo: "smk762/argus-lens",
    docs: [
      "README.md",
      "docs/install.md",
      "docs/usage.md",
      "docs/cli.md",
      "docs/caption-result.md",
      "docs/backends.md",
      "docs/reconciliation.md",
      "docs/refinement.md",
      "docs/evaluation.md",
      "docs/server.md",
      "docs/docker.md",
      "docs/immich.md",
      "docs/gpu-sharing.md",
      "docs/replay.md",
      "docs/dataset-export.md",
      "docs/supabase-writeup.md",
    ],
    // The generated CLI reference is titled with the bare command name; the write-up's own title is a sentence.
    titles: { "docs/cli.md": "CLI reference", "docs/supabase-writeup.md": "Supabase exporter and agent eval" },
  },
  {
    short: "curator",
    package: "argus-curator",
    repo: "smk762/argus-curator",
    docs: [
      "README.md",
      "docs/scoring.md",
      "docs/face-attributes.md",
      "docs/face-sources.md",
      "docs/scene-tags.md",
      "docs/garments.md",
      "docs/nudity.md",
      "docs/policy-check.md",
      "docs/moderation.md",
      "docs/prefilter.md",
      "docs/crops.md",
      "docs/sidecars.md",
      "docs/xmp.md",
      "docs/manifest.md",
      "docs/synthetic-face-sets.md",
      "docs/http-api.md",
      "docs/cli.md",
      "docs/gpu.md",
    ],
  },
  // DESIGN.md is quarry's design doc (status, rationale, where the build diverged), its only page beyond the README.
  { short: "quarry", package: "argus-quarry", repo: "smk762/argus-quarry", docs: ["README.md", "DESIGN.md"] },
  { short: "forge", package: "argus-forge", repo: "smk762/argus-forge", docs: ["README.md"] },
  { short: "proof", package: "argus-proof", repo: "smk762/argus-proof", docs: ["README.md"] },
  {
    short: "puppet",
    package: "argus-puppet",
    repo: "smk762/argus-puppet",
    docs: [
      "README.md",
      "docs/index.md",
      "docs/metrics.md",
      "docs/pose-vector.md",
      "docs/conditioning.md",
      "docs/models.md",
      "docs/deploy.md",
      "docs/server.md",
      "docs/cli.md",
    ],
    // docs/index.md is the overview beside the README; the generated CLI reference is titled with the bare command name.
    titles: { "docs/index.md": "Overview", "docs/cli.md": "CLI reference" },
  },
  {
    short: "atlas",
    package: "argus-atlas",
    repo: "smk762/argus-atlas",
    docs: [
      "README.md",
      "docs/your-first-bake.md",
      "docs/styles.md",
      "docs/relief.md",
      "docs/data-sources.md",
      "docs/alignment-gate.md",
      "docs/chunks-and-mosaic.md",
      "docs/cli.md",
    ],
  },
  // spec.md is darkroom's design doc.
  { short: "darkroom", package: "argus-darkroom", repo: "smk762/argus-darkroom", docs: ["README.md", "spec.md"] },
  {
    short: "mint",
    package: "argus-mint",
    repo: "smk762/argus-mint",
    docs: [
      "README.md",
      "docs/catalogue.md",
      "docs/drafts.md",
      "docs/review.md",
      "docs/customise.md",
      "docs/deploy.md",
      "docs/api.md",
      "docs/cli.md",
    ],
  },
  {
    short: "survey",
    package: "argus-survey",
    repo: "smk762/argus-survey",
    // SPEC.md is survey's design doc. TODO.md is a planning file and stays out.
    docs: [
      "README.md",
      "SPEC.md",
      "docs/steps.md",
      "docs/methods.md",
      "docs/datums.md",
      "docs/data-sources.md",
      "docs/provenance.md",
      "docs/runbook.md",
      "docs/atlas-showcase.md",
      "docs/api.md",
      "docs/cli.md",
    ],
    // The generated CLI reference is titled with the bare command name.
    titles: { "docs/cli.md": "CLI reference" },
  },
  {
    short: "mask",
    package: "argus-mask",
    repo: "smk762/argus-mask",
    // spec.md is mask's design doc.
    docs: [
      "README.md",
      "spec.md",
      "docs/consent.md",
      "docs/likeness-release.md",
      "docs/consented-faces.md",
      "docs/synthetic-faces.md",
      "docs/splat-heads.md",
      "docs/voices.md",
      "docs/backgrounds.md",
    ],
  },
  {
    short: "scout",
    package: "argus-scout",
    repo: "smk762/argus-scout",
    docs: [
      "README.md",
      "docs/config.md",
      "docs/sources.md",
      "docs/signals.md",
      "docs/narrative.md",
      "docs/channels.md",
      "docs/api.md",
      "docs/operations.md",
      "docs/cli.md",
    ],
    // The generated CLI reference is titled with the bare command name.
    titles: { "docs/cli.md": "CLI reference" },
  },
  {
    short: "echo",
    package: "argus-echo",
    repo: "smk762/argus-echo",
    // voice-cloning.md carries the consent rules next to the clone guide. engines/miso/README.md is outside docs/ and stays out.
    docs: [
      "README.md",
      "docs/api.md",
      "docs/voice-cloning.md",
      "docs/xtts.md",
      "docs/qwen.md",
      "docs/whisper.md",
      "docs/miso-api.md",
      "docs/miso-config.md",
      "docs/new-engine.md",
    ],
  },
  // DESIGN.md and SECURITY.md stay out for now: the issue (#29) asks for the README and the guides for using it.
  { short: "iris", package: "argus-iris", repo: "smk762/argus-iris", docs: ["README.md", "docs/install.md", "docs/operating.md"] },
  {
    short: "herald",
    package: "argus-herald",
    repo: "smk762/argus-herald",
    // The research notes and reports are lab notebooks and stay out.
    docs: [
      "README.md",
      "docs/digests.md",
      "docs/posts.md",
      "docs/channels.md",
      "docs/media.md",
      "docs/metrics.md",
      "docs/privacy.md",
    ],
  },
  // The detector servers: the README is its only doc. They ship as images, not on PyPI.
  { short: "retina", package: "argus-retina", repo: "smk762/argus-retina", docs: ["README.md"], pypi: false },
  // SUITE.md is left out: it is the suite map written for agents (every repo's CLAUDE.md imports it).
  { short: "cortex", package: "argus-cortex", repo: "smk762/argus-cortex", docs: ["README.md"] },
  {
    short: "auditor",
    package: "ai-code-auditor",
    repo: "smk762/ai-code-auditor",
    docs: ["README.md", "docs/spec.md", "docs/deployment.md", "docs/repair-quickstart.md"],
    // spec.md opens with "AI Code Auditor - Current Product Spec", which repeats the package name.
    titles: { "docs/spec.md": "Product spec" },
    // Installed from its repo, not PyPI.
    pypi: false,
  },
];

export const BRANCH = "dev";

/**
 * A package's architecture decision records (ADR-0001 in argus-cortex): `docs/adr/README.md`, the index,
 * and one `docs/adr/NNNN-kebab-title.md` per decision. They are not on the allowlist: `docs:pull` imports
 * whatever the package's `dev` branch has there, through the same opsec gate. `0000-template.md` is the
 * template, not a decision, and stays out.
 */
export const ADR_DIR = "docs/adr";
export const ADR_INDEX = `${ADR_DIR}/README.md`;
// Lowercase letters include non-ASCII (`0003-café.md`). `ls-tree` quotes those names unless `-z` is set.
const ADR_FILE = /^docs\/adr\/(\d{4})-[\p{Ll}0-9-]+\.md$/u;

/**
 * A path as `git ls-tree --name-only` prints it. With `core.quotePath` (the default) a non-ASCII
 * name arrives wrapped in quotes with C escapes (`\303\251`); `-z` output is the path itself.
 * @param {string} path
 */
function gitListedPath(path) {
  if (!path.startsWith('"') || !path.endsWith('"')) return path;
  const body = path.slice(1, -1);
  const bytes = [];
  for (let i = 0; i < body.length; i++) {
    if (body[i] !== "\\") {
      bytes.push(body.charCodeAt(i));
      continue;
    }
    const next = body[i + 1];
    if (next >= "0" && next <= "7") {
      bytes.push(Number.parseInt(body.slice(i + 1, i + 4), 8));
      i += 3;
      continue;
    }
    const simple = { a: 7, b: 8, f: 12, n: 10, r: 13, t: 9, v: 11, "\\": 92, '"': 34 };
    bytes.push(simple[next] ?? next.charCodeAt(0));
    i += 1;
  }
  return Buffer.from(bytes).toString("utf8");
}

/** The ADR's number from its file name (`docs/adr/0003-x.md` -> 3), or null for any other file (the index and the template included). */
export function adrNumber(file) {
  const found = ADR_FILE.exec(file);
  return found && Number(found[1]) > 0 ? Number(found[1]) : null;
}

/** Whether a file is an imported ADR page: the index or a numbered record. */
export const isAdrFile = (file) => file === ADR_INDEX || adrNumber(file) !== null;

/**
 * The ADR files to import from a listing of `docs/adr/`, in page order: the index, then the records by
 * number. None without the index (ADR-0001 requires one, and it is the section's landing page).
 */
export function adrFiles(paths) {
  const names = paths.map(gitListedPath);
  if (!names.includes(ADR_INDEX)) return [];
  const records = names.filter((path) => adrNumber(path) !== null).sort((a, b) => adrNumber(a) - adrNumber(b) || a.localeCompare(b));
  return [ADR_INDEX, ...records];
}

/** A YAML scalar or flow list as front matter writes one (`accepted`, `2026-11-28`, `[3, 4]`), with any ` # comment` dropped. */
function yamlValue(raw) {
  const value = raw.replace(/\s+#.*$/, "").trim();
  const list = /^\[(.*)\]$/.exec(value);
  if (list) return list[1].split(",").map((item) => yamlValue(item)).filter((item) => item !== "");
  return value.replace(/^(["'])(.*)\1$/, "$2");
}

/**
 * A leading `---` front matter block, read as flat `key: value` lines (all an ADR has), and the markdown
 * after it. Without one, `data` is empty and `body` is the markdown as given. The renderer shows only the
 * body: front matter parsed as markdown would be a rule and a setext heading.
 *
 * @returns {{ data: Record<string, string | string[]>, body: string }}
 */
export function frontMatter(markdown) {
  const found = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(markdown);
  if (!found) return { data: {}, body: markdown };
  const data = {};
  for (const line of found[1].split(/\r?\n/)) {
    const pair = /^([A-Za-z][\w-]*):(.*)$/.exec(line);
    if (pair) data[pair[1]] = yamlValue(pair[2]);
  }
  return { data, body: markdown.slice(found[0].length) };
}

const numbers = (value) => (Array.isArray(value) ? value : value ? [value] : []).map(Number).filter((n) => Number.isInteger(n) && n > 0);

/**
 * What the record keeps of a numbered ADR's front matter: its status (`proposed`, `accepted`,
 * `superseded` or `deprecated`), the date it was decided, and the ADR numbers it supersedes and is
 * superseded by. Null for any other page.
 *
 * @returns {{ number: number, status: string, date: string, supersedes: number[], supersededBy: number[] } | null}
 */
export function adrOf(file, markdown) {
  const number = adrNumber(file);
  if (number === null) return null;
  const { data } = frontMatter(markdown);
  const text = (value) => (typeof value === "string" ? value : "");
  return {
    number,
    status: text(data.status).toLowerCase(),
    date: text(data.date),
    supersedes: numbers(data.supersedes),
    supersededBy: numbers(data["superseded-by"]),
  };
}

/**
 * The route under /packages/<short>: "" for the README, `adr` for the ADR index and `adr/<name>` for an
 * ADR, else the file's name, lower case, without `.md`.
 */
export function slugOf(file) {
  if (file === "README.md") return "";
  if (file === ADR_INDEX) return "adr";
  const name = posix.basename(file, ".md").toLowerCase();
  return adrNumber(file) !== null ? `adr/${name}` : name;
}

/** The page's title: the package name for the README, an override in `titles`, else its first `#` heading outside a code fence (after any front matter). */
export function titleOf(pkg, file, markdown) {
  if (file === "README.md") return pkg.package;
  if (pkg.titles?.[file]) return pkg.titles[file];
  let fenced = false;
  for (const line of frontMatter(markdown).body.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) fenced = !fenced;
    else if (!fenced && /^# /.test(line)) return line.slice(2).replace(/`/g, "").trim();
  }
  return slugOf(file);
}

/**
 * The version at `describe` (`git describe --tags --long`), as setuptools-scm
 * renders it: the tag itself on a tagged commit, else the tag's last number
 * bumped plus `.devN+g<sha>` (v0.15.0-9-gf9aae0bbf -> 0.15.1.dev9+gf9aae0bbf).
 */
export function versionOf(describe) {
  const found = /^v?(.+)-(\d+)-g([0-9a-f]+)$/.exec(describe.trim());
  if (!found) throw new Error(`cannot read a version from \`git describe\` output ${JSON.stringify(describe)}`);
  const [, tag, distance, sha] = found;
  return versionFrom(tag, Number(distance), sha);
}

/** `0.15.0` at the tag itself, else the next patch's dev release (`0.15.1.dev9+gf9aae0bbf`), as setuptools-scm writes it. */
export function versionFrom(tag, distance, sha) {
  const bare = tag.replace(/^v/, "");
  if (distance === 0) return bare;
  const bumped = bare.replace(/(\d+)(?!.*\d)/, (n) => String(Number(n) + 1));
  return `${bumped}.dev${distance}+g${sha}`;
}

/**
 * The release a `dev` commit builds on. `git describe` only sees tags in the
 * commit's own history, but a release cut as a reviewed PR from `dev` into a
 * protected `main` is tagged on the merge commit, which `dev` never contains
 * (argus-forge v0.2.0, argus-cortex v0.5.0). Such a tag still released the dev
 * commit that is its second parent. So a tag counts when its commit, or its
 * merge's second parent, is in the commit's history; the newest one wins.
 *
 * @param {{ tag: string, commit: string, released: string[] }[]} tags newest first; `released` = the commits it released (itself, and a merge's second parent)
 * @param {(ancestor: string) => boolean} isAncestor whether a commit is in the dev commit's history
 * @returns {{ tag: string, base: string } | null}
 */
export function releaseOf(tags, isAncestor) {
  for (const { tag, released } of tags) {
    const base = released.find((c) => isAncestor(c));
    if (base) return { tag, base };
  }
  return null;
}

const REMOTE = /^[a-z][a-z0-9+.-]*:|^\/\//i;

/** `decodeURI`, or the string as written when it holds a malformed escape (`100%-coverage.md`): a doc's link never fails the build. */
export function safeDecodeURI(path) {
  try {
    return decodeURI(path);
  } catch {
    return path;
  }
}

/**
 * Where an image src points inside the package's own repo, as a repo path, or
 * null for anything else. A relative src resolves against the doc's folder; a
 * raw.githubusercontent.com URL into the same repo (atlas links its figures at
 * `main` that way) is read at the recorded commit instead, since the page's
 * `img-src` should need no third-party origin. Other remote images (badges)
 * are null: the renderer drops them and nothing fetches them. So is any path
 * that, once decoded and normalized, leaves the repo (`..`, `../x`, `/x`) or
 * names its root (`.`), or that the allowlist keeps out: anything under a
 * hidden folder (`.claude/`, `.github/`), an agent or planning file
 * (CLAUDE, AGENTS, TODO) or a notebook.
 */
export function repoImagePath(pkg, file, src) {
  const raw = `https://raw.githubusercontent.com/${pkg.repo}/`;
  let path;
  if (src.startsWith(raw)) {
    const rest = src.slice(raw.length).split(/[?#]/)[0].split("/").slice(1).join("/");
    if (!rest) return null;
    path = posix.normalize(safeDecodeURI(rest));
  } else {
    if (REMOTE.test(src) || src.startsWith("/") || src.startsWith("#")) return null;
    path = posix.normalize(posix.join(posix.dirname(file), safeDecodeURI(src.split(/[?#]/)[0])));
  }
  return insideRepo(path) && !keptOut(path) ? path : null;
}

/** A normalized repo path that stays inside the repo and names a file under it. */
const insideRepo = (path) => path !== "." && path !== ".." && !path.startsWith("../") && !posix.isAbsolute(path);

/** A repo path the allowlist keeps out of the public docs, for an image as for a page. */
const keptOut = (path) => path.split("/").some((part) => part.startsWith(".") || /^(CLAUDE|AGENTS|TODO)(\.|$)|notebook/i.test(part));

/** Every image a doc shows from its own repo, as repo paths (markdown images only: raw HTML is never rendered). */
export function repoImages(pkg, file, markdown) {
  const found = new Set();
  for (const match of markdown.matchAll(/!\[[^\]]*\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)) {
    const path = repoImagePath(pkg, file, match[1]);
    if (path) found.add(path);
  }
  return [...found];
}

