import { describe, expect, it } from "vitest";

import sitemap from "@/app/sitemap";
import { SERVICES } from "@/content/services";
import { llmsTxt } from "@/lib/llms";
import { HOME_URL, SITE_NAME, SITE_URL } from "@/lib/site";

describe("llms.txt", () => {
  const text = llmsTxt();
  const lines = text.split("\n");
  const links = [...text.matchAll(/\]\((\S+?)\)/g)].map((match) => match[1]);

  it("opens with the site's name and a one-line summary, as llmstxt.org lays it out", () => {
    expect(lines[0]).toBe(`# ${SITE_NAME}`);
    expect(lines[2]).toMatch(/^> \S/);
    expect(lines.filter((l) => l.startsWith("# "))).toHaveLength(1);
  });

  it("links every page in the sitemap once, at its canonical URL", () => {
    const pages = links.filter((link) => link.startsWith(`${SITE_URL}/`));
    expect([...pages].sort()).toEqual(sitemap().map((entry) => entry.url).sort());
    expect(new Set(pages).size).toBe(pages.length);
  });

  it("links nowhere but this site and the landing page", () => {
    for (const link of links) expect(link.startsWith(`${SITE_URL}/`) || link.startsWith(HOME_URL), link).toBe(true);
  });

  it("keeps each list item on one line: a link, then an optional note", () => {
    const items = lines.filter((l) => l.startsWith("-"));
    expect(items.length).toBeGreaterThan(SERVICES.length);
    for (const entry of items) expect(entry).toMatch(/^- \[[^[\]]+\]\(https:\/\/\S+\)(: \S.*)?$/);
  });

  it("says what each service is", () => {
    for (const service of SERVICES) {
      const entry = lines.find((l) => l.includes(`/setup/services/${service.id}/)`));
      const summary = service.summary.replace(/\s+/g, " ").trim().replace(/\[([^\]]*)\]\([^)]*\)/g, "$1");
      expect(entry, service.id).toContain(`: ${summary}`);
    }
  });

  it("puts decision records under Optional, after everything else", () => {
    const optional = lines.indexOf("## Optional");
    const adrs = lines.flatMap((l, i) => (/\/adr\//.test(l) ? [i] : []));
    if (adrs.length === 0) return expect(optional).toBe(-1);
    expect(Math.min(...adrs)).toBeGreaterThan(optional);
    expect(lines.slice(optional + 1).some((l) => l.startsWith("## "))).toBe(false);
  });
});
