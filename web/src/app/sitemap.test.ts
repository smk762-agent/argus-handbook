import { readdirSync } from "node:fs";
import { relative, sep } from "node:path";

import { describe, expect, it } from "vitest";

import { PACKAGE_DOCS, packageHref, subPages } from "@/lib/packageDocs";
import { SITE_URL } from "@/lib/site";

import robots, { CONTENT_SIGNAL } from "./robots";
import sitemap from "./sitemap";

/** Every route the export writes, from the files: each static page.mdx/page.tsx, and the package routes it generates. */
function routes(): string[] {
  const app = __dirname;
  const pages = readdirSync(app, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /^page\.(mdx|tsx)$/.test(entry.name))
    .map((entry) => relative(app, entry.parentPath).split(sep).join("/"))
    .filter((dir) => !dir.includes("["))
    .map((dir) => (dir ? `/${dir}` : "/"));
  const packages = PACKAGE_DOCS.flatMap((pkg) => [packageHref(pkg.short), ...subPages(pkg).map((page) => packageHref(pkg.short, page.slug))]);
  return [...pages, ...packages].map((route) => new URL(route === "/" ? "/" : `${route}/`, SITE_URL).href).sort();
}

describe("the sitemap", () => {
  const urls = sitemap().map((entry) => entry.url);

  it("lists every page once, as its canonical URL with the trailing slash", () => {
    expect([...urls].sort()).toEqual(routes());
    expect(new Set(urls).size).toBe(urls.length);
  });

  it("has only the site's own absolute URLs", () => {
    for (const url of urls) expect(url.startsWith(`${SITE_URL}/`), url).toBe(true);
  });

  it("is named in robots.txt", () => {
    expect(robots().sitemap).toBe(`${SITE_URL}/sitemap.xml`);
  });

  it("declares Content-Signal for search, AI input and AI training", () => {
    const rules = robots().rules;
    const rule = Array.isArray(rules) ? rules[0] : rules;
    expect(rule.other?.["Content-Signal"]).toBe(CONTENT_SIGNAL);
    expect(CONTENT_SIGNAL).toBe("search=yes, ai-input=yes, ai-train=yes");
  });
});
