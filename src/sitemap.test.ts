import { describe, expect, it, vi } from "vite-plus/test";

import { getPublishedSlugs } from "./content";
import { GET as getSitemap } from "./pages/sitemap-0.xml";
import { GET as getIndex } from "./pages/sitemap-index.xml";
import { publicPaths } from "./sitemap";

vi.mock("./content", () => ({ getPublishedSlugs: vi.fn() }));

const site = new URL("https://adealma.pt");
const published = vi.mocked(getPublishedSlugs);
const fixed = ["/", "/about", "/projects", "/pt", "/pt/about", "/pt/projects"];

describe("Public sitemap", () => {
  it("points the index to the canonical sitemap", async () => {
    const response = getIndex({ site });
    expect(response.headers.get("content-type")).toContain("application/xml");
    const xml = await response.text();
    expect(xml).toContain('<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
    expect(xml).toContain("<sitemap><loc>https://adealma.pt/sitemap-0.xml</loc></sitemap>");
  });

  it("lists the current published projects once in each language, including after unpublishing all of them", async () => {
    published.mockResolvedValueOnce(["nova-casa", "nova-casa"]).mockResolvedValueOnce([]);
    for (const projects of [["/projects/nova-casa", "/pt/projects/nova-casa"], []]) {
      const response = await getSitemap({ site });
      expect(response.status).toBe(200);
      expect(response.headers.get("content-type")).toContain("application/xml");
      expect(response.headers.get("cache-control")).toBe("no-store");
      const xml = await response.text();
      expect(xml).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
      const urls = [...xml.matchAll(/<url><loc>([^<]+)<\/loc><\/url>/g)].map((match) => match[1]);
      expect(urls.toSorted()).toEqual(
        [...fixed, ...projects].map((path) => site.origin + path).toSorted(),
      );
    }
  });

  it("encodes legacy slugs and escapes XML", async () => {
    published.mockResolvedValueOnce(["casa-d'água&mar"]);
    const xml = await (await getSitemap({ site })).text();
    expect(xml).toContain("<loc>https://adealma.pt/pt/projects/casa-d&apos;%C3%A1gua%26mar</loc>");
  });

  it.each(["", ".", "..", "a/b", String.raw`a\b`, "a?draft", "a#frag"])(
    "rejects invalid path segments (%s)",
    (slug) => {
      expect(() => publicPaths([slug])).toThrow("Invalid project slug");
    },
  );

  it("keeps a stalled or cancelled CMS read isolated from later crawls", async () => {
    const stalled = Promise.withResolvers<Array<string>>();
    published.mockReturnValueOnce(stalled.promise).mockResolvedValueOnce(["nova-casa"]);
    const first = getSitemap({ site });
    const next = await getSitemap({ site });
    expect(await next.text()).toContain("/projects/nova-casa</loc>");
    stalled.reject(new DOMException("Cancelled", "AbortError"));
    expect((await first).status).toBe(503);
  });

  it("signals temporary CMS failure without publishing a fallback list", async () => {
    published.mockRejectedValueOnce(new Error("Unavailable"));
    const response = await getSitemap({ site });
    expect(response.status).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.text()).toBe("");
    published.mockResolvedValueOnce([]);
    expect((await getSitemap({ site })).status).toBe(200);
  });
});
