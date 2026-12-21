/**
 * The text of /llms.txt (https://llmstxt.org/): a Markdown index of the handbook for coding agents and answer
 * engines. Built from the nav manifest, like the sitemap, so a new page is in it without another step.
 */
import { DOCS_PAGES, type DocsNavPage } from "@/components/docs/docsNav";
import { SERVICES, serviceHref } from "@/content/services";
import { HOME_URL, SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";

/** What a page holds, for the pages whose nav label alone doesn't say. A service's note is its summary. */
const NOTES: Record<string, string> = {
  "/": "what the suite is, and where each package's docs are",
  "/setup": "the external services the packages depend on, and which package uses which",
  "/setup/lora-datasets": "how curator, lens, forge and proof take images to a trained and evaluated LoRA",
  "/packages": "every package, with the commit its docs were imported at",
  ...Object.fromEntries(SERVICES.map((service) => [serviceHref(service.id), service.summary])),
};

/** A page's URL as its canonical names it: absolute, with the export's trailing slash. */
const url = (href: string): string => new URL(href === "/" ? "/" : `${href}/`, SITE_URL).href;

// Link text and notes sit on one line each; a newline or a "]" in one would break the list item.
const line = (text: string): string => text.replace(/\s+/g, " ").trim();
// A note is Markdown that may link within the site by path; here it keeps the link's text, so each page is linked once.
const plain = (markdown: string): string => line(markdown).replace(/\[([^\]]*)\]\([^)]*\)/g, "$1");
const item = (text: string, href: string, note?: string): string =>
  `- [${line(text).replace(/[[\]]/g, "")}](${href})${note ? `: ${plain(note)}` : ""}`;

const isAdr = (page: DocsNavPage): boolean => /\/adr(\/|$)/.test(page.href);
/** A page under a package carries the package's name: "Installation" alone says nothing in a flat list. */
const pageItem = (page: DocsNavPage): string =>
  item(page.parent ? `${page.parent.label}: ${page.label}` : page.label, url(page.href), NOTES[page.href]);

export function llmsTxt(): string {
  const top = DOCS_PAGES.filter((page) => !page.parent);
  const guides = DOCS_PAGES.filter((page) => page.parent && !isAdr(page));
  const adrs = DOCS_PAGES.filter((page) => page.parent && isAdr(page));
  const sections = [...new Set(top.map((page) => page.section))].map((title) => ({
    title,
    pages: top.filter((page) => page.section === title),
  }));
  return (
    [
      `# ${SITE_NAME}`,
      `> ${SITE_DESCRIPTION}`,
      `The Argus suite is a set of open-source Python packages. Its landing page, with each package's install line, live demos and write-ups, is [dragonhound.dev](${HOME_URL}), which has its own [llms.txt](${new URL("/llms.txt", HOME_URL).href}).`,
      ...sections.flatMap(({ title, pages }) => [`## ${title}`, pages.map(pageItem).join("\n")]),
      ...(guides.length ? ["## Package guides", guides.map(pageItem).join("\n")] : []),
      // llmstxt.org: a section named "Optional" holds what a reader short on context can skip.
      ...(adrs.length ? ["## Optional", adrs.map(pageItem).join("\n")] : []),
    ].join("\n\n") + "\n"
  );
}
