import { llmsTxt } from "@/lib/llms";

// Written to out/llms.txt at build time, like the sitemap: the static export has no server, so this handler
// only ever runs during the build.
export const dynamic = "force-static";

export function GET(): Response {
  return new Response(llmsTxt(), { headers: { "Content-Type": "text/plain; charset=utf-8" } });
}
