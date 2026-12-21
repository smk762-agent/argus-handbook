// Post-build: put schema.org JSON-LD on every exported docs page. React never writes
// this block (CLAUDE.md: no dangerouslySetInnerHTML, no inline script of our own);
// the static HTML gets it here, then scripts/csp.mjs hashes the inline body.
//
// A JSON-LD block is data, not a script that runs. `<` is escaped as `\u003c` so a
// title cannot close the tag. Pages with noindex (the 404) are left alone.
//
//   node scripts/jsonld.mjs [outDir]   (run by `npm run build`, before csp.mjs)
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const SITE_URL = "https://docs.dragonhound.dev";
const SITE_NAME = "Argus docs";
const SITE_DESCRIPTION =
  "Docs for the Argus suite: setting up the services it depends on, and each package's own docs, imported from its dev branch.";
const HOME_URL = "https://dragonhound.dev/";
const ORG_ID = `${HOME_URL}#org`;
const WEBSITE_ID = `${SITE_URL}/#website`;

/** @param {string} value */
function decode(value) {
  return value
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/** @param {string} html @param {RegExp} re */
function attr(html, re) {
  const match = re.exec(html);
  return match ? decode(match[1]) : "";
}

/** @param {string} html */
export function pageMeta(html) {
  const robots = attr(html, /<meta\b[^>]*\bname=["']robots["'][^>]*\bcontent=["']([^"']*)["'][^>]*>/i)
    || attr(html, /<meta\b[^>]*\bcontent=["']([^"']*)["'][^>]*\bname=["']robots["'][^>]*>/i);
  const canonical =
    attr(html, /<link\b[^>]*\brel=["']canonical["'][^>]*\bhref=["']([^"']+)["'][^>]*>/i) ||
    attr(html, /<link\b[^>]*\bhref=["']([^"']+)["'][^>]*\brel=["']canonical["'][^>]*>/i);
  const title = attr(html, /<title>([^<]*)<\/title>/i);
  const description =
    attr(html, /<meta\b[^>]*\bname=["']description["'][^>]*\bcontent=["']([^"']*)["'][^>]*>/i) ||
    attr(html, /<meta\b[^>]*\bcontent=["']([^"']*)["'][^>]*\bname=["']description["'][^>]*>/i);
  return { robots, canonical, title, description };
}

/** @param {string} part */
function crumbName(part) {
  return decodeURIComponent(part).replace(/-/g, " ");
}

/**
 * @param {string} url
 * @param {string} headline the page's own title, used for the last crumb
 */
function crumbs(url, headline) {
  const path = new URL(url).pathname.replace(/\/$/, "") || "/";
  const items = [{ name: SITE_NAME, item: `${SITE_URL}/` }];
  if (path === "/") return items;
  const parts = path.split("/").filter(Boolean);
  let href = SITE_URL;
  for (const [index, part] of parts.entries()) {
    href += `/${part}`;
    const last = index === parts.length - 1;
    items.push({ name: last ? headline : crumbName(part), item: `${href}/` });
  }
  return items;
}

/**
 * @param {{ canonical: string, title: string, description: string }} page
 * @returns {Record<string, unknown>}
 */
export function jsonLdForPage(page) {
  const headline = page.title.replace(new RegExp(` · ${SITE_NAME}$`), "") || SITE_NAME;
  const description = page.description || SITE_DESCRIPTION;
  const isHome = page.canonical === `${SITE_URL}/` || page.canonical === SITE_URL;
  /** @type {Record<string, unknown>[]} */
  const graph = [
    {
      "@type": "WebSite",
      "@id": WEBSITE_ID,
      url: `${SITE_URL}/`,
      name: SITE_NAME,
      description: SITE_DESCRIPTION,
      publisher: { "@id": ORG_ID },
    },
    {
      "@type": "Organization",
      "@id": ORG_ID,
      name: "Dragonhound Labs",
      url: HOME_URL,
    },
  ];
  if (isHome) {
    graph.push({
      "@type": "WebPage",
      "@id": `${page.canonical}#webpage`,
      url: page.canonical,
      name: headline,
      description,
      isPartOf: { "@id": WEBSITE_ID },
    });
  } else {
    graph.push({
      "@type": "TechArticle",
      "@id": `${page.canonical}#article`,
      headline,
      description,
      url: page.canonical,
      mainEntityOfPage: page.canonical,
      isPartOf: { "@id": WEBSITE_ID },
      publisher: { "@id": ORG_ID },
      author: { "@id": ORG_ID },
    });
    const trail = crumbs(page.canonical, headline);
    graph.push({
      "@type": "BreadcrumbList",
      itemListElement: trail.map((crumb, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: crumb.name,
        item: crumb.item,
      })),
    });
  }
  return { "@context": "https://schema.org", "@graph": graph };
}

/** @param {Record<string, unknown>} data */
export function jsonLdScript(data) {
  const body = JSON.stringify(data).replace(/</g, "\\u003c");
  return `<script type="application/ld+json">${body}</script>`;
}

/**
 * @param {string} html
 * @returns {string} html with a JSON-LD block in <head>, or unchanged when the page is noindex or has no canonical.
 */
export function withJsonLd(html) {
  if (html.includes('type="application/ld+json"') || html.includes("type='application/ld+json'")) return html;
  const meta = pageMeta(html);
  if (!meta.canonical || /\bnoindex\b/i.test(meta.robots)) return html;
  const tag = jsonLdScript(jsonLdForPage(meta));
  if (!/<\/head>/i.test(html)) throw new Error("no </head> to put JSON-LD in");
  return html.replace(/<\/head>/i, `${tag}</head>`);
}

function htmlFiles(dir) {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && e.name.endsWith(".html"))
    .map((e) => join(e.parentPath, e.name));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const out = process.argv[2] ?? "out";
  const files = htmlFiles(out);
  let wrote = 0;
  for (const file of files) {
    const before = readFileSync(file, "utf8");
    const after = withJsonLd(before);
    if (after !== before) {
      writeFileSync(file, after);
      wrote++;
    }
  }
  console.log(`jsonld: ${wrote} page(s)`);
}
