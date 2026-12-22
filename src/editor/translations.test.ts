import { expect, it } from "vite-plus/test";

import { hasPlaceholder } from "./descriptions";
import { move, withFocus } from "./gallery";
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

it("asks again for only the language that lacks a description", () => {
  const both = joinPage({ pt, en });
  const [first] = both.images;
  const image = { ...first.image, meta: { ...first.image.meta, altEn: "" } };
  const saved = { ...both, images: [{ ...first, image }, both.images[1]] };
  const stored = { pt: splitPage(saved, pt, "pt"), en: splitPage(saved, en, "en") };
  expect(stored.pt.images[0]).toMatchObject({ alt: "barco" });
  expect(stored.pt.images[0].image.meta?.altFallback).toBeUndefined();
  expect(stored.en.images[0]).toMatchObject({
    alt: "about",
    image: { meta: { altFallback: true } },
  });
  expect(hasPlaceholder(joinPage(stored))).toBe(true);
  expect(hasPlaceholder(both)).toBe(false);
});

it("pairs every use of a repeated file with its own translation", () => {
  const twice = {
    pt: pageFields.parse({ ...pt, images: [slide("a", "um"), slide("a", "dois")] }),
    en: pageFields.parse({
      ...en,
      images: [slide("a", "one"), slide("a", "two"), slide("a", "three")],
    }),
  };
  const both = joinPage(twice);
  expect(both.images.map(({ image }) => image.meta?.altEn)).toEqual(["one", "two", "three"]);
  expect(isChanged("pages", splitPage(both, twice.en, "en"), twice.en)).toBe(false);
});

it("leaves each language's own gallery alone until the gallery is edited", () => {
  const focus = { x: 0.5, y: 0.1 };
  const mine = pageFields.parse({
    ...en,
    images: [
      { ...slide("b", "stones"), note: "kept" },
      slide("a", "boat", { focus, credit: "someone" }),
      slide("c", "street"),
    ],
  });
  const both = joinPage({ pt, en: mine });
  const typed = { ...both, title: { ...both.title, pt: "novo" } };
  expect(isChanged("pages", splitPage(typed, mine, "en"), mine)).toBe(false);
  expect(splitPage(typed, pt, "pt").images).toHaveLength(2);

  const moved = { ...typed, images: move(typed.images, 0, 1) };
  const [stones, boat, street] = splitPage(moved, mine, "en").images;
  expect([stones, boat, street].map(({ alt }) => alt)).toEqual(["stones", "boat", "street"]);
  expect(stones).toHaveProperty("note", "kept");
  expect(boat.image.meta).toMatchObject({ focus, credit: "someone" });
  expect(boat).not.toHaveProperty("origin");
});

it("keeps a photo that was removed and added again, and a swap of the same file", () => {
  const both = joinPage({ pt, en });
  const { origin: _, ...again } = both.images[1];
  const readded = { ...both, images: [both.images[0], again] };
  for (const [locale, original] of [
    ["pt", pt],
    ["en", en],
  ] as const) {
    expect(splitPage(readded, original, locale).images).toHaveLength(2);
  }
  const twice = pageFields.parse({ ...pt, images: [slide("a", "um"), slide("a", "dois")] });
  const same = joinPage({ pt: twice, en: twice });
  const swapped = { ...same, images: same.images.toReversed() };
  expect(splitPage(swapped, twice, "pt").images.map(({ alt }) => alt)).toEqual(["dois", "um"]);
});

it("applies a second reorder to both languages after the first was saved", () => {
  const other = { ...en, images: en.images.toReversed() };
  const both = joinPage({ pt, en: other });
  const first = { ...both, images: both.images.toReversed() };
  const stored = { pt: splitPage(first, pt, "pt"), en: splitPage(first, other, "en") };
  const reopened = joinPage(stored);
  const back = { ...reopened, images: reopened.images.toReversed() };
  expect(splitPage(back, stored.pt, "pt").images.map(({ alt }) => alt)).toEqual([
    "barco",
    "pedras",
  ]);
  expect(splitPage(back, stored.en, "en").images.map(({ alt }) => alt)).toEqual(["boat", "stones"]);
});

it("applies a new framing to both languages", () => {
  const both = joinPage({ pt, en });
  const focus = { x: 0.5, y: 0.9 };
  const images = both.images.with(0, {
    ...both.images[0],
    image: withFocus(both.images[0].image, focus),
  });
  const framed = { ...both, images };
  expect(splitPage(framed, pt, "pt").images[0].image.meta?.focus).toEqual(focus);
  expect(splitPage(framed, en, "en").images[0].image.meta?.focus).toEqual(focus);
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
