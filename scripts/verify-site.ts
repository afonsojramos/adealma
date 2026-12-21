import assert from "node:assert/strict";

const base = new URL(process.argv[2] ?? "https://adealma.pt");
const canonicalOrigin = new URL(process.argv[3] ?? base.origin).origin;
const images = new Set<string>();

async function get(path: string, status = 200) {
  const url = new URL(path, base);
  assert.equal(url.origin, base.origin, `${path}: URL outside the site`);
  const response = await fetch(url, {
    signal: AbortSignal.timeout(30_000),
  });
  assert.equal(response.status, status, `${path}: expected HTTP ${status}`);
  assert.equal(new URL(response.url).origin, base.origin, `${path}: redirected away from the site`);
  return response;
}

function unescapeUrl(value: string) {
  return value.replaceAll("&apos;", "'").replaceAll("&#39;", "'").replaceAll("&amp;", "&");
}

async function sitemapUrls(path: string) {
  const response = await get(path);
  assert.match(response.headers.get("content-type") ?? "", /^application\/xml/);
  const xml = await response.text();
  return [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => unescapeUrl(match[1])).toSorted();
}

async function checkPage(path: string) {
  const html = await (await get(path)).text();
  assert.match(html, /<title>[^<]*a de alma<\/title>/i, `${path}: missing site content`);
  assert.ok(
    html.includes(`rel="canonical" href="${canonicalOrigin}${path}"`),
    `${path}: canonical URL does not use ${canonicalOrigin}`,
  );
  assert.ok(!html.includes('href="https://adealma.com'), `${path}: link uses the expired domain`);
  for (const match of html.matchAll(/(?:\bsrc|data-preview-src)="([^"]+)"/g)) {
    const source = match[1];
    if (source && (source.includes("/images/") || source.includes("/_emdash/api/media/"))) {
      images.add(unescapeUrl(source));
    }
  }

  if (/^\/(?:pt\/)?(?:about|projects)$/.test(path)) {
    const main = /<main[^>]*data-paragraph-count="(\d+)"[^>]*>([\s\S]*?)<\/main>/.exec(html);
    assert.ok(main, `${path}: missing paragraph count`);
    const paragraphs = [...main[2].matchAll(/<p\b/g)];
    assert.equal(paragraphs.length, Number(main[1]), `${path}: missing paragraphs`);
    if (path.endsWith("/about") && paragraphs.length > 0) {
      const carousel = main[2].indexOf("data-carousel");
      assert.ok(
        carousel > paragraphs[0].index && carousel < (paragraphs[1]?.index ?? Infinity),
        `${path}: carousel must follow the first paragraph`,
      );
    }
  }
  return html;
}

// Discover projects independently of the sitemap so missing and stale URLs both fail.
async function projectSlugs(prefix: string) {
  const html = await checkPage(`${prefix}/projects`);
  return [...html.matchAll(/\bdata-slug="([^"]+)"/g)]
    .map((match) => encodeURIComponent(unescapeUrl(match[1])))
    .toSorted();
}

const [slugs, portugueseSlugs] = await Promise.all([projectSlugs(""), projectSlugs("/pt")]);
assert.deepEqual(portugueseSlugs, slugs, "Project lists differ between languages");
const paths = ["/", "/about", "/projects", ...slugs.map((slug) => `/projects/${slug}`)];
const localizedPaths = [...paths, ...paths.map((path) => (path === "/" ? "/pt" : `/pt${path}`))];
assert.deepEqual(await sitemapUrls("/sitemap-index.xml"), [`${canonicalOrigin}/sitemap-0.xml`]);
assert.deepEqual(
  await sitemapUrls("/sitemap-0.xml"),
  localizedPaths.map((path) => canonicalOrigin + path).toSorted(),
);
await Promise.all(
  localizedPaths
    .values()
    .filter((path) => path !== "/projects" && path !== "/pt/projects")
    .map(checkPage),
);

assert.ok(images.size > 0, "No project or about images were rendered");
await Promise.all(
  [...images].map(async (image) => {
    const response = await get(image);
    assert.match(response.headers.get("content-type") ?? "", /^image\//, `${image}: not an image`);
    assert.ok((await response.arrayBuffer()).byteLength > 0, `${image}: empty image`);
  }),
);

const robots = await (await get("/robots.txt")).text();
assert.ok(
  robots.includes(`Sitemap: ${canonicalOrigin}/sitemap-index.xml`),
  "Missing sitemap in robots.txt",
);
assert.ok(!robots.includes("https://adealma.com"), "robots.txt contains the expired domain");

// The local EmDash login points to the canonical production origin. Check
// each local shortcut without following that login redirect off the dev server.
async function redirect(path: string, expected: string) {
  const response = await fetch(new URL(path, base), {
    redirect: "manual",
    signal: AbortSignal.timeout(10_000),
  });
  assert.ok([301, 302, 307, 308].includes(response.status), path + " must redirect");
  const target = new URL(response.headers.get("location") ?? "", base);
  assert.equal(target.origin, base.origin);
  assert.equal(target.pathname, expected);
}
await redirect("/admin", "/_emdash/admin");
if (base.origin === canonicalOrigin) {
  const admin = await get("/admin");
  assert.match(new URL(admin.url).pathname, /^\/_emdash\//, "Admin shortcut did not reach EmDash");
}
await redirect("/editar", "/_emdash/admin/login");
const preview = await get("/editar/prever", 403);
assert.match(preview.headers.get("cache-control") ?? "", /no-store/);
await get("/this-page-does-not-exist", 404);
await get("/projects/this-project-does-not-exist", 404);
await get("/pt/projects/this-project-does-not-exist", 404);

console.log(
  `HTTP checks passed for ${localizedPaths.length} pages, ${images.size} images, SEO URLs, the EmDash login route and 404s.`,
);
