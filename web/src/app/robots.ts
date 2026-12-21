import type { MetadataRoute } from "next";

import { SITE_URL } from "@/lib/site";

// Written to out/robots.txt at build time. Cloudflare's managed robots.txt, when it is on for the zone,
// is prepended to this file, so the Sitemap line still reaches crawlers.
// Content-Signal matches dragonhound.dev: the docs exist to make the Argus suite known
// (https://contentsignals.org/).
export const dynamic = "force-static";

export const CONTENT_SIGNAL = "search=yes, ai-input=yes, ai-train=yes";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      other: { "Content-Signal": CONTENT_SIGNAL },
    },
    sitemap: new URL("/sitemap.xml", SITE_URL).href,
  };
}
