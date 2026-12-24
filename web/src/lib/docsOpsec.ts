/**
 * The opsec gate for published docs (epic argus-studio#169, Approach 6). The
 * rules live in `scripts/opsec.mjs`, the one source both this module (the
 * vitest gate over the handbook's own pages and the imported package docs) and
 * `scripts/package-docs.mjs` (which gates every package doc before it writes
 * anything) use. It refuses, never redacts: a docs page that names a private or
 * link-local address, a home-directory or server path, an email address, or a
 * term on the private denylist fails, and the author swaps in a placeholder
 * (`<GPU_HOST>`, `<LAN_HOST>`, `<AGENT_HOST>`) or a container path.
 *
 * Loopback (`localhost`, `127.0.0.1`) and documentation ranges are fine: they
 * name nothing real. The denylist is never committed; CI passes it in through
 * the `DOCS_OPSEC_DENYLIST` secret (comma or newline separated).
 */
import { imageOpsecFindings as imageFindings, opsecFindings as findings, parseDenylist as parse } from "../../scripts/opsec.mjs";

export interface OpsecFinding {
  rule: "private-ip" | "link-local" | "home-path" | "server-path" | "email" | "denylist";
  match: string;
  line: number;
}

/** Parses the denylist secret: comma or newline separated, blanks dropped. */
export function parseDenylist(raw: string | undefined): string[] {
  return parse(raw);
}

/**
 * Every opsec problem in `text`, with its 1-based line. Empty means it may be published. The denylist has no
 * default, so no caller can forget it: pass `gateDenylist()`, or `[]` where none applies.
 */
export function opsecFindings(text: string, denylist: string[]): OpsecFinding[] {
  return findings(text, denylist);
}

/** Every opsec problem in the text an image carries (an SVG's source, EXIF/XMP/comments). */
export function imageOpsecFindings(path: string, data: Buffer, denylist: string[]): OpsecFinding[] {
  return imageFindings(path, data, denylist);
}

/**
 * The denylist the gate runs with. In GitHub Actions (`GITHUB_ACTIONS=true`),
 * where the secret lives, a missing or empty `DOCS_OPSEC_DENYLIST` is an error,
 * not an empty list: a renamed or deleted secret reads as unset, and would let
 * the gate pass without the private terms. The one exception is a fork's or
 * Dependabot's pull request, which GitHub gives no secrets: ci.yml sets
 * `DOCS_OPSEC_NO_SECRETS=true` there, the built-in patterns still run, and the
 * push to dev after a merge checks again with the secret. Elsewhere (a local run,
 * another runner that never had the secret) it may be empty.
 */
export function gateDenylist(env: Record<string, string | undefined> = process.env): string[] {
  const denylist = parseDenylist(env.DOCS_OPSEC_DENYLIST);
  if (denylist.length === 0 && env.GITHUB_ACTIONS === "true" && env.DOCS_OPSEC_NO_SECRETS !== "true") {
    throw new Error("DOCS_OPSEC_DENYLIST is unset or empty in GitHub Actions: the opsec gate would skip the private denylist");
  }
  return denylist;
}
