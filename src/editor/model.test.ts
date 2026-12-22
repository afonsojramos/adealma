import { describe, expect, it } from "vite-plus/test";

import {
  groupPages,
  saveLocalDraft,
  media,
  projectFields,
  projectProblems,
  pageProblems,
  projectSlug,
  itemSchema,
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
  preview: { id: "lista", filename: "lista.webp" },
  banner: { id: "final", filename: "final.webp" },
});
const first = house.images[0];
describe("Project editing", () => {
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
  it("asks for every missing part of a project, field by field", () => {
    expect(projectProblems(house)).toEqual({});
    for (const [field, change] of Object.entries({
      title: { title: " " },
      location: { location: "" },
      date: { date: "25" },
      end_date: { end_date: "2024" },
      preview: { preview: null },
      banner: { banner: undefined },
      images: { images: [] },
      description_pt: { description_pt: "" },
      description_en: { description_en: "" },
    })) {
      expect(Object.keys(projectProblems({ ...house, ...change }))).toEqual([field]);
    }
  });
  it("never asks an editor for a photo description", () => {
    const blank = { ...first, alt: "", image: { ...first.image, alt: "" } };
    expect(projectProblems({ ...house, images: [blank], banner: blank.image })).toEqual({});
    expect(
      pageProblems({ title: "Sobre", paragraphs: [{ text: "Olá" }], images: [blank] }),
    ).toEqual({});
  });
  it("points at the paragraph that is empty", () => {
    const data = { title: "Sobre", paragraphs: [{ text: "Olá" }, { text: " " }], images: [] };
    expect(Object.keys(pageProblems(data))).toEqual(["paragraph-1"]);
    expect(Object.keys(pageProblems({ title: "", paragraphs: [], images: [] }))).toEqual([
      "title",
      "paragraphs",
    ]);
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
