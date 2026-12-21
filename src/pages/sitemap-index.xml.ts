import type { APIContext } from "astro";

import { sitemap } from "../sitemap";

export function GET({ site }: Pick<APIContext, "site">) {
  return sitemap(site, "sitemapindex", ["/sitemap-0.xml"]);
}
