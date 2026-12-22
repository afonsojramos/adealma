import { expect, it } from "vite-plus/test";

import { pageFields, siteFields } from "./model";
import {
  isChanged,
  joinPage,
  joinSite,
  pageProblems,
  siteProblems,
  splitPage,
  splitSite,
} from "./translations";

const file = (id: string) => "/_emdash/api/media/file/" + id + ".webp";
const slide = (id: string, alt: string, meta?: object) => ({
  image: { src: file(id), alt, ...(meta && { meta }) },
  alt,
});
const pt = pageFields.parse({
  title: "sobre",
  paragraphs: [{ text: "Um" }, { text: "Dois" }],
  images: [slide("a", "barco", { storageKey: "a.webp" }), slide("b", "pedras")],
  extra: "pt",
});
const en = pageFields.parse({
  title: "about",
  paragraphs: [{ text: "One" }, { text: "Two" }],
  images: [slide("a", "boat"), slide("b", "stones")],
  extra: "en",
});

it("shows both languages together and changes neither by opening them", () => {
  const both = joinPage({ pt, en });
  expect(both.title).toEqual({ pt: "sobre", en: "about" });
  expect(both.paragraphs[1]).toEqual({ pt: "Dois", en: "Two" });
  expect(both.images[0].image.meta).toMatchObject({ altEn: "boat", storageKey: "a.webp" });
  for (const [locale, original] of [
    ["pt", pt],
    ["en", en],
  ] as const) {
    const back = splitPage(both, original, locale);
    expect(isChanged("pages", back, original)).toBe(false);
    expect(back).toHaveProperty("extra", locale);
  }
});

it("saves only the language that changed", () => {
  const both = joinPage({ pt, en });
  const edited = { ...both, title: { ...both.title, en: "about us" } };
  expect(isChanged("pages", splitPage(edited, pt, "pt"), pt)).toBe(false);
  expect(isChanged("pages", splitPage(edited, en, "en"), en)).toBe(true);
});

it("moves photos in both languages and keeps each description", () => {
  const both = joinPage({ pt, en });
  const moved = { ...both, images: both.images.toReversed() };
  expect(splitPage(moved, pt, "pt").images.map(({ alt }) => alt)).toEqual(["pedras", "barco"]);
  expect(splitPage(moved, en, "en").images.map(({ alt }) => alt)).toEqual(["stones", "boat"]);
  expect(splitPage(moved, en, "en").images[0].image.meta?.altEn).toBeUndefined();
});

it("loses nothing when the languages have different lengths or photos", () => {
  const longer = {
    ...en,
    paragraphs: [...en.paragraphs, { text: "Three" }],
    images: [...en.images, ...pageFields.parse({ images: [slide("c", "street")] }).images],
  };
  const both = joinPage({ pt, en: longer });
  expect(both.paragraphs[2]).toEqual({ pt: "", en: "Three" });
  expect(both.images.at(-1)).toMatchObject({ alt: "", image: { meta: { altEn: "street" } } });
  expect(Object.keys(pageProblems(both))).toEqual(["paragraph-2-pt"]);
});

it("uses each language's own title while a description is missing, then asks again", () => {
  const both = joinPage({ pt, en });
  const image = { src: file("d"), alt: "sobre", meta: { altFallback: true } };
  const saved = { ...both, images: [{ image, alt: "sobre" }] };
  const stored = { pt: splitPage(saved, pt, "pt"), en: splitPage(saved, en, "en") };
  expect([stored.pt.images[0].alt, stored.en.images[0].alt]).toEqual(["sobre", "about"]);
  const [again] = joinPage(stored).images;
  expect(again.image.meta).toMatchObject({ altFallback: true, altEn: "" });
});

it("keeps both languages of the site's own texts", () => {
  const site = {
    pt: siteFields.parse({ site_name: "a de alma", site_slogan: "casas", description: "Texto" }),
    en: siteFields.parse({ site_name: "a de alma", site_slogan: "homes", description: "Text" }),
  };
  const both = joinSite(site);
  expect(isChanged("site_copy", splitSite(both, site.en, "en"), site.en)).toBe(false);
  const edited = { ...both, site_slogan: { pt: "casas", en: " " } };
  expect(splitSite(edited, site.pt, "pt")).toEqual(site.pt);
  expect(Object.keys(siteProblems(edited))).toEqual(["site_slogan-en"]);
});
