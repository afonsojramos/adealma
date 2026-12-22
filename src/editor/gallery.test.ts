import { expect, it } from "vite-plus/test";

import { objectPosition } from "../image";
import { projectMedia } from "../public-media";
import {
  applyDescription,
  editSlide,
  isWanted,
  movedIndex,
  move,
  patched,
  photoKeys,
  withFocus,
} from "./gallery";
import type { PhotoSet } from "./gallery";
import { cover, editableValues, editProject, projectData, projectFields } from "./model";

const file = (id: string) => "/_emdash/api/media/file/" + id + ".webp";
const slide = (id: string, alt = id) => ({ image: { src: file(id), alt }, alt });
const result = { pt: "Rua de pedra.", en: "Stone street." };

it("follows the selected photo through every reorder", () => {
  const rows = ["a", "b", "c", "d"];
  for (const selected of rows.keys()) {
    for (const from of rows.keys()) {
      for (const to of rows.keys()) {
        expect(move(rows, from, to)[movedIndex(selected, from, to)]).toBe(rows[selected]);
      }
    }
  }
});

it("gives repeated files distinct keys", () => {
  expect(new Set(photoKeys([slide("a"), slide("b"), slide("a")])).size).toBe(3);
});

it("updates a slot with its gallery photo until the two differ", () => {
  const data: PhotoSet = {
    images: [slide("a"), slide("b")],
    banner: cover(slide("b")),
    preview: { ...cover(slide("b")), alt: "Outro texto" },
  };
  const photo = withFocus({ ...cover(slide("b")), alt: "Pátio" }, { x: 0.5, y: 0.2 });
  const next = patched(data, editSlide(data, 1, photo));
  expect(next.images[1].alt).toBe("Pátio");
  expect(next.banner).toEqual(photo);
  expect(next.preview?.alt).toBe("Outro texto");
  expect(editSlide({ images: data.images }, 0, photo)).not.toHaveProperty("banner");
});

it("keeps a photo added while another field was being edited", () => {
  const before = projectFields.parse({ title: "Casa", images: [slide("a")] });
  const added = patched(before, (data) => ({ images: [...data.images, slide("b")] }));
  const typed = patched(added, { title: "Casa nova" });
  expect(typed.images).toHaveLength(2);
  expect(typed.title).toBe("Casa nova");
});

it("replaces a description only while the text it was asked to replace is still there", () => {
  const data: PhotoSet = { images: [slide("a", "street view"), slide("b", "")] };
  const job = { src: file("a"), was: { alt: "street view", altEn: undefined } };
  const done = patched(data, applyDescription(data, job, result));
  expect(done.images[0].alt).toBe(result.pt);
  expect(done.images[0].image.meta?.altEn).toBe(result.en);
  expect(done.images[1]).toBe(data.images[1]);

  const typed = { images: [slide("a", "Rua")] };
  expect(isWanted(typed, job)).toBe(false);
  expect(applyDescription(typed, job, result).images).toEqual(typed.images);
  expect(applyDescription(data, job, result, "en").images?.[0].alt).toBe(result.en);
});

it("describes every blank copy of a file and leaves written ones alone", () => {
  const blank = cover(slide("a", ""));
  const data: PhotoSet = { images: [slide("a", "Escrita à mão")], banner: blank };
  const job = { src: file("a") };
  expect(isWanted(data, job)).toBe(true);
  const next = patched(data, applyDescription(data, job, result));
  expect(next.images[0].alt).toBe("Escrita à mão");
  expect(next.banner?.alt).toBe(result.pt);
});

it("carries a chosen framing to the site, automatic slots and save checks", () => {
  const focus = { x: 0.5, y: 0.8 };
  const image = withFocus(cover(slide("a")), focus);
  const plain = projectFields.parse({ images: [slide("a")] });
  const framed = projectData({ ...plain, images: [{ image, alt: "a" }] });
  expect(editProject(framed).banner).toBeUndefined();
  expect(editProject({ ...framed, banner: cover(slide("a")) }).banner).toBeDefined();
  expect(editableValues("projects", framed)).not.toEqual(
    editableValues("projects", projectData(plain)),
  );
  const media = projectMedia(framed, "pt");
  expect([media.images[0].image, media.banner, media.preview].map((m) => m.meta?.focus)).toEqual([
    focus,
    focus,
    focus,
  ]);
  expect(objectPosition(focus)).toBe("50% 80%");
});

it.each([{ x: 2, y: 0 }, { x: "0,width=9", y: 0 }, "auto", null])(
  "returns to automatic framing for %j without losing the photo",
  (focus) => {
    const image = { src: file("a"), alt: "a", meta: { focus, storageKey: "a.webp" } };
    const media = projectMedia({ images: [{ image, alt: "a" }], banner: image, preview: null });
    expect(media.images).toHaveLength(1);
    expect(media.banner.src).toBe(file("a"));
    expect(media.banner.meta?.focus).toBeUndefined();
  },
);
