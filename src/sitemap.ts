import { localePath } from "./i18n/routes";
import { locales } from "./i18n/ui";

export function publicPaths(slugs: Array<string>): Array<string> {
  const projects = [...new Set(slugs)].map((slug) => {
    // Dot segments would resolve outside the project route even after encoding.
    if (!slug || slug === "." || slug === ".." || /[/\\?#]/.test(slug)) {
      throw new Error("Invalid project slug");
    }
    return `/projects/${encodeURIComponent(slug)}`;
  });
  const paths = ["/", "/about", "/projects", ...projects];
  return locales.flatMap((locale) => paths.map((path) => localePath(locale, path)));
}

function escapeXml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export function sitemap(
  site: URL | undefined,
  root: "sitemapindex" | "urlset",
  paths: Array<string>,
): Response {
  if (!site) {
    throw new Error("Missing canonical site URL");
  }
  const tag = root === "sitemapindex" ? "sitemap" : "url";
  const entries = paths.map((path) => {
    const url = escapeXml(new URL(path, site).href);
    return `<${tag}><loc>${url}</loc></${tag}>`;
  });
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<${root} xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${entries.join("\n")}
</${root}>`;
  return new Response(xml, {
    headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "no-store" },
  });
}
