import type { APIContext } from "astro";

import { getPublishedSlugs } from "../content";
import { publicPaths, sitemap } from "../sitemap";

export async function GET({ site }: Pick<APIContext, "site">) {
  try {
    return sitemap(site, "urlset", publicPaths(await getPublishedSlugs()));
  } catch {
    // Keep the last successful crawl intact if the CMS cannot supply the inventory.
    return new Response(null, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
