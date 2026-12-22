import { expect, it } from "vite-plus/test";

import { objectPosition } from "../image";
import { projectMedia } from "../public-media";
import { move, patched, photoKeys, requeued, withFocus } from "./gallery";
import type { Upload } from "./gallery";
import { cover, editableValues, projectFields } from "./model";

const file = (id: string) => "/_emdash/api/media/file/" + id + ".webp";
const slide = (id: string, alt = id) => ({ image: { src: file(id), alt }, alt });

it("moves a photo without losing or repeating any", () => {
  expect(move(["a", "b", "c"], 0, 2)).toEqual(["b", "c", "a"]);
  expect(move(["a", "b", "c"], 2, 0)).toEqual(["c", "a", "b"]);
});

it("gives repeated files distinct keys", () => {
  expect(new Set(photoKeys([slide("a"), slide("b"), slide("a")])).size).toBe(3);
});

it("keeps a photo added while another field was being edited", () => {
  const before = projectFields.parse({ title: "Casa", images: [slide("a")] });
  const added = patched(before, (data) => ({ images: [...data.images, slide("b")] }));
  const typed = patched(added, { title: "Casa nova" });
  expect(typed.images).toHaveLength(2);
  expect(typed.title).toBe("Casa nova");
});

it("carries a chosen framing to its own place on the site only", () => {
  const focus = { x: 0.5, y: 0.8 };
  const plain = projectFields.parse({
    images: [slide("a")],
    banner: cover(slide("b")),
    preview: cover(slide("c")),
  });
  const framed = { ...plain, banner: withFocus(cover(slide("b")), focus) };
  expect(editableValues("projects", framed)).not.toEqual(editableValues("projects", plain));
  const media = projectMedia({ ...framed, preview: framed.preview }, "pt");
  expect([media.images[0].image, media.banner, media.preview].map((m) => m.meta?.focus)).toEqual([
    undefined,
    focus,
    undefined,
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

const upload = (id: string, extra?: Partial<Upload>): Upload => ({
  id,
  file: new File([], id),
  ...extra,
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
