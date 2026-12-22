import { describe, expect, it } from "vite-plus/test";

import {
  editProject,
  groupPages,
  saveLocalDraft,
  media,
  pinned,
  projectData,
  projectFields,
  projectProblem,
  projectSlug,
  itemSchema,
  states,
} from "./model";

const house = projectFields.parse({
  title: "Pátio São João",
  location: "Braga",
  date: "2025",
  description_pt: "Uma casa.",
  description_en: "A house.",
  images: ["rua", "jardim"].map((id) => ({
    alt: id,
    image: { id, filename: id + ".webp", provider: "local" },
  })),
  extra: "preserve",
});
const first = house.images[0];
const second = house.images[1];
describe("Project editing", () => {
  it("binds automatic crops to the first slide after reopening and reordering", () => {
    const reopened = editProject(projectData(house));
    expect(reopened.preview).toBeUndefined();
    const updated = projectData({ ...reopened, images: [second, first] });
    expect(updated.preview?.src).toBe("/_emdash/api/media/file/jardim.webp");
    expect(updated.banner).toEqual(updated.preview);
    expect(updated.banner?.alt).toBe("jardim");
    expect(updated).toHaveProperty("extra", "preserve");
  });
  it("keeps existing artwork and alternative descriptions during status changes", () => {
    const old = { ...house, banner: { ...first.image, alt: "Fachada" }, preview: second.image };
    const saved = projectData({ ...editProject(old), sale_status: "sold" });
    expect(saved.banner).toEqual(pinned(old.banner));
    expect(saved.preview).toEqual(pinned(old.preview));
    expect(states[saved.sale_status]).toBe("Vendido");
  });
  it("resolves new R2 keys and rejects missing and foreign media", () => {
    expect(media.parse({ id: "old", meta: { storageKey: "photo-v2.jpg" } }).src).toBe(
      "/_emdash/api/media/file/photo-v2.jpg",
    );
    for (const data of [
      {},
      { src: "https://example.com/x" },
      { meta: { storageKey: "../x.jpg" } },
    ]) {
      expect(media.safeParse(data).success).toBe(false);
    }
  });
  it("generates a distinct address for accented names", () => {
    const existing = itemSchema.parse({
      id: "1",
      locale: "en",
      slug: "patio-sao-joao",
      status: "draft",
      data: {},
    });
    expect(projectSlug(house.title, [existing])).toBe("patio-sao-joao-2");
  });
  it("requires complete bilingual content, ordered years and described photos", () => {
    expect(projectProblem(house)).toBe("");
    for (const change of [
      { title: " " },
      { description_pt: "" },
      { description_en: "" },
      { date: "25" },
      { end_date: "2024" },
      { images: [] },
      { images: [{ ...first, alt: "" }] },
    ]) {
      expect(projectProblem({ ...house, ...change })).not.toBe("");
    }
  });
});

it("keeps both edits when two tabs resume one browser draft", () => {
  const rows = new Map<string, string>();
  const storage = {
    setItem: (k: string, v: string) => rows.set(k, v),
    removeItem: (k: string) => rows.delete(k),
  };
  const firstKey = saveLocalDraft(storage, "p:", house);
  const secondKey = saveLocalDraft(storage, "p:", { ...house, title: "B" }, firstKey);
  const thirdKey = saveLocalDraft(storage, "p:", { ...house, title: "C" }, firstKey);
  storage.removeItem(firstKey);
  expect([...rows.keys()]).toEqual([secondKey, thirdKey]);
  expect(rows.get(secondKey)).toContain('"B"');
  expect(rows.get(thirdKey)).toContain('"C"');
});

it("groups the six translations into three pages by collection and slug", () => {
  const items = ["en", "pt"].flatMap((locale) =>
    ["about", "projects", "site-copy"].map((slug) =>
      itemSchema.parse({ slug, locale, id: slug + "-" + locale, status: "published", data: {} }),
    ),
  );
  const pages = groupPages(
    items.filter((i) => i.slug !== "site-copy"),
    items.filter((i) => i.slug === "site-copy"),
  );
  expect(pages.map((page) => [page.pt?.id, page.en?.id])).toEqual([
    ["site-copy-pt", "site-copy-en"],
    ["projects-pt", "projects-en"],
    ["about-pt", "about-en"],
  ]);
  const incomplete = groupPages(
    items.filter((i) => i.locale === "pt"),
    [],
  );
  expect(incomplete[2].en).toBeUndefined();
  expect(incomplete[0].pt).toBeUndefined();
});
