// ci.yml's private denylist: required, except on a pull request GitHub gives no secrets (a fork's or Dependabot's).
// The docs:check step's own script is run here, with a stand-in npm, so both cases are tested without the secret.
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const CI = join(__dirname, "..", "..", "..", ".github", "workflows", "ci.yml");
const NO_SECRETS =
  "DOCS_OPSEC_NO_SECRETS: ${{ github.event.pull_request.head.repo.fork || github.event.pull_request.user.login == 'dependabot[bot]' }}";

/** The one step of ci.yml that runs `command`. */
function step(command: string): string {
  const found = readFileSync(CI, "utf8")
    .split(/\n {6}- /)
    .filter((s) => s.startsWith("run: ") && s.split("\n").some((line) => line.replace("run: ", "").trim() === command));
  expect(found, command).toHaveLength(1);
  return found[0];
}

// A container that mounts only web/ (CLAUDE.md, Commands) has no ci.yml to read; CI always has it.
describe.skipIf(!existsSync(CI) && process.env.GITHUB_ACTIONS !== "true")("ci.yml without the private denylist", () => {
  let bin: string;
  beforeAll(() => {
    bin = mkdtempSync(join(tmpdir(), "handbook-ci-"));
    writeFileSync(join(bin, "npm"), '#!/bin/sh\necho "npm $*"\n');
    chmodSync(join(bin, "npm"), 0o755);
  });
  afterAll(() => rmSync(bin, { recursive: true, force: true }));

  const run = (denylist: string, noSecrets: string) => {
    const script = step("npm run docs:check").split("run: |\n")[1].split("\n        env:")[0].replace(/^ {10}/gm, "");
    return spawnSync("sh", ["-e", "-c", script], {
      env: { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}`, DOCS_OPSEC_DENYLIST: denylist, DOCS_OPSEC_NO_SECRETS: noSecrets },
      encoding: "utf8",
    });
  };

  it("fails a push or this repo's own pull request", () => {
    for (const noSecrets of ["false", ""]) {
      const { status, stdout } = run("", noSecrets);
      expect(status).toBe(1);
      expect(stdout).toContain("::error::DOCS_OPSEC_DENYLIST is empty");
      expect(stdout).not.toContain("npm run docs:check");
    }
  });

  it("warns on a fork's or Dependabot's pull request, and still checks the docs", () => {
    const { status, stdout } = run("", "true");
    expect(status).toBe(0);
    expect(stdout).toContain("::warning::");
    expect(stdout).toContain("npm run docs:check");
  });

  it("says nothing when the denylist is there", () => {
    expect(run("a-term", "false")).toMatchObject({ status: 0, stdout: "npm run docs:check\n" });
  });

  // The pull request's author, not the run's actor, so a re-run by someone else keeps the answer.
  it("lets only those pull requests off, in both steps the gate runs in", () => {
    for (const command of ["npm run docs:check", "npm test"]) {
      expect(step(command)).toContain(NO_SECRETS);
      expect(step(command)).toContain("DOCS_OPSEC_DENYLIST: ${{ secrets.DOCS_OPSEC_DENYLIST }}");
    }
  });
});
