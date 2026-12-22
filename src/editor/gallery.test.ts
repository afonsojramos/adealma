import { expect, it } from "vite-plus/test";

import { objectPosition } from "../image";
import { projectMedia } from "../public-media";
import {
  applyDescription,
  editSlide,
  editSlot,
  isDescribing,
  isWanted,
  movedIndex,
  move,
  patched,
  photoKeys,
  relocated,
  requeued,
  withFocus,
} from "./gallery";
import type { PhotoSet, Upload } from "./gallery";
import type { Photo } from "./model";
import { cover, editableValues, editProject, pinned, projectData, projectFields } from "./model";

const file = (id: string) => "/_emdash/api/media/file/" + id + ".webp";
const slide = (id: string, alt = id) => ({ image: { src: file(id), alt }, alt });
const upload = (id: string, extra?: Partial<Upload>): Upload => ({
  id,
  file: new File([], id),
  ...extra,
});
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
  const focus = { x: 0.5, y: 0.2 };
  const edit = (photo: Photo) => withFocus({ ...photo, alt: "Pátio" }, focus);
  const next = patched(data, editSlide(data, 1, edit));
  expect(next.images[1].alt).toBe("Pátio");
  expect(next.banner).toMatchObject({ alt: "Pátio", meta: { focus } });
  expect(next.preview?.alt).toBe("Outro texto");
  expect(editSlide({ images: data.images }, 0, edit)).not.toHaveProperty("banner");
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
  const job = {
    id: "1",
    src: file("a"),
    replace: { alt: "street view", altEn: undefined, place: 0 },
  };
  const done = patched(data, applyDescription(data, job, result));
  expect(done.images[0].alt).toBe(result.pt);
  expect(done.images[0].image.meta?.altEn).toBe(result.en);
  expect(done.images[1]).toBe(data.images[1]);

  const typed = { images: [slide("a", "Rua")] };
  expect(isWanted(typed, job)).toBe(false);
  expect(applyDescription(typed, job, result)).toEqual({});
  expect(applyDescription(data, job, result, "en").images?.[0].alt).toBe(result.en);
});

it("describes every blank copy of a file and leaves written ones alone", () => {
  const blank = cover(slide("a", ""));
  const data: PhotoSet = { images: [slide("a", "Escrita à mão")], banner: blank };
  const job = { id: "1", src: file("a") };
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

it("keeps a new description when a framing change was waiting to apply", () => {
  const before: PhotoSet = { images: [slide("a", "street view")] };
  const job = {
    id: "1",
    src: file("a"),
    replace: { alt: "street view", altEn: undefined, place: 0 },
  };
  const described = patched(before, applyDescription(before, job, result));
  const framed = patched(
    described,
    editSlide(described, 0, (photo) => withFocus(photo, { x: 0.5, y: 1 })),
  );
  expect(framed.images[0].alt).toBe(result.pt);
  expect(framed.images[0].image.meta).toMatchObject({ altEn: result.en, focus: { y: 1 } });
});

it("replaces only the chosen photo's description, not a slot framed on its own", () => {
  const preview = withFocus(cover(slide("a", "street view")), { x: 0.5, y: 0 });
  const data: PhotoSet = { images: [slide("a", "street view")], preview };
  const replace = { alt: "street view", altEn: undefined, place: 0 };
  const gallery = patched(
    data,
    applyDescription(data, { id: "1", src: file("a"), replace }, result),
  );
  expect(gallery.images[0].alt).toBe(result.pt);
  expect(gallery.preview).toEqual(preview);
  const job = { id: "1", src: file("a"), replace: { ...replace, place: "preview" as const } };
  const slot = patched(data, applyDescription(data, job, result));
  expect(slot.images).toBe(data.images);
  expect(slot.preview).toMatchObject({ alt: result.pt, meta: { focus: { y: 0 } } });
});

it("remembers a chosen slot photo after it has also been first in the gallery", () => {
  const [a, b] = [slide("a"), slide("b")];
  const chosen = projectFields.parse({ images: [b, a], preview: pinned(cover(b)) });
  const reopened = editProject(projectFields.parse(projectData(chosen)));
  expect(reopened.banner).toBeUndefined();
  const moved = projectData({ ...reopened, images: [a, b].map((row) => ({ ...row })) });
  expect(moved.preview?.src).toBe(file("b"));
  expect(moved.banner?.src).toBe(file("a"));
  expect(editableValues("projects", chosen)).not.toEqual(
    editableValues("projects", { ...chosen, preview: cover(b) }),
  );
  expect(editSlot({ images: [] }, "banner", pinned)).toEqual({});
});

it("sends a retried file after the current one without restarting it", () => {
  const failed = upload("a", { error: "x" });
  const sending = upload("b");
  const refused = upload("c", { error: "x", refused: true });
  for (const rows of [
    requeued([failed, sending, refused], "a"),
    requeued([failed, sending, refused]),
  ]) {
    expect(rows.find((row) => !row.error)).toBe(sending);
    expect(rows.at(-1)).toMatchObject({ id: "a", error: undefined });
    expect(rows).toContain(refused);
  }
});

it("keeps an older chosen slot photo that was saved without a mark", () => {
  const [a, b] = [slide("a"), slide("b")];
  const opened = editProject(projectFields.parse({ images: [a, b], preview: cover(b) }));
  const reopened = editProject(projectData({ ...opened, images: opened.images.toReversed() }));
  const moved = projectData({ ...reopened, images: reopened.images.toReversed() });
  expect([moved.preview?.src, moved.banner?.src]).toEqual([file("b"), file("a")]);
});

it("keeps a replacement on its own copy of a repeated file", () => {
  const data: PhotoSet = { images: [slide("a", "igual"), slide("b"), slide("a", "igual")] };
  const job = { id: "1", src: file("a"), replace: { alt: "igual", altEn: undefined, place: 2 } };
  const next = patched(data, applyDescription(data, job, result));
  expect(next.images.map(({ alt }) => alt)).toEqual(["igual", "b", result.pt]);
  expect([0, 1, 2].map((place) => isDescribing(data, [job], place))).toEqual([false, false, true]);
  expect(
    isWanted(
      patched(
        data,
        editSlide(data, 2, (p) => ({ ...p, alt: "Escrita" })),
      ),
      job,
    ),
  ).toBe(false);

  const [moved] = relocated([job], (index) => movedIndex(index, 2, 0));
  const images = move(data.images, 2, 0);
  expect(applyDescription({ images }, moved, result).images?.[0].alt).toBe(result.pt);
  expect(relocated([job], () => null)).toEqual([]);
  expect(relocated([{ id: "2", src: file("a") }], () => null)).toHaveLength(1);
});

it("does not call a blank slot missing while its description is on the way", () => {
  const preview = cover(slide("c", ""));
  const data: PhotoSet = { images: [slide("a")], preview };
  const replace = { alt: "", altEn: undefined, place: "preview" as const };
  expect(isDescribing(data, [{ id: "1", src: file("c"), replace }], "preview")).toBe(true);
});
