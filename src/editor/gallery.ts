import type { Locale } from "../i18n/ui";
import type { Focus } from "../image";
import type { Descriptions } from "./descriptions";
import { fillDescription, withEnglish } from "./descriptions";
import type { Photo, Slide } from "./model";
import { cover, sameImage } from "./model";

// The list and the end of a project page each hold one photo. An empty slot
// follows the first photo in the gallery.
export type CropSlot = "banner" | "preview";
export interface PhotoSet {
  images: Array<Slide>;
  banner?: Photo | null;
  preview?: Photo | null;
}

/** Uploads, descriptions and typing overlap, so each edit starts from the latest data. */
type Next<T> = Partial<T> | ((data: T) => Partial<T>);
export type Change<T> = (next: Next<T>) => void;
export function patched<T extends object>(data: T, next: Next<T>): T {
  return { ...data, ...(typeof next === "function" ? next(data) : next) };
}

/** Generate for photos without text, or replace text that still reads `was`. */
export interface DescribeJob {
  src: string;
  was?: { alt: string; altEn: string | undefined };
}

export function move<T>(rows: Array<T>, index: number, to: number) {
  const next = rows.slice();
  const [row] = next.splice(index, 1);
  next.splice(to, 0, row);
  return next;
}

/** Where a selected row ends up after another row, or itself, has moved. */
export function movedIndex(selected: number, from: number, to: number) {
  if (selected === from) {
    return to;
  }
  if (from < selected && to >= selected) {
    return selected - 1;
  }
  return from > selected && to <= selected ? selected + 1 : selected;
}

/** EmDash reuses one file for identical uploads, so a path alone can repeat. */
export function photoKeys(images: Array<Slide>) {
  const seen = new Map<string, number>();
  return images.map(({ image: { src } }) => {
    const count = seen.get(src) ?? 0;
    seen.set(src, count + 1);
    return src + "#" + count;
  });
}

/** Edit a gallery photo, along with any slot that still shows the same version of it. */
export function editSlide(data: PhotoSet, index: number, photo: Photo): Partial<PhotoSet> {
  const slide = data.images[index];
  const before = cover(slide);
  const follow = (slot: Photo | null | undefined) => (sameImage(slot, before) ? photo : slot);
  return {
    images: data.images.with(index, { ...slide, image: photo, alt: photo.alt }),
    ...(data.banner && { banner: follow(data.banner) }),
    ...(data.preview && { preview: follow(data.preview) }),
  };
}

export function withFocus(photo: Photo, focus: Focus | undefined): Photo {
  return { ...photo, meta: { ...photo.meta, focus } };
}

export function photosIn(data: PhotoSet) {
  return [...data.images.map(cover), data.banner, data.preview].filter((photo) => !!photo);
}

function awaits(photo: Photo, { src, was }: DescribeJob) {
  return (
    photo.src === src &&
    (was ? photo.alt === was.alt && photo.meta?.altEn === was.altEn : !photo.alt.trim())
  );
}

/** A job is over once someone has typed, removed or replaced every photo it was for. */
export function isWanted(data: PhotoSet, job: DescribeJob) {
  return photosIn(data).some((photo) => awaits(photo, job));
}

export function applyDescription(
  data: PhotoSet,
  job: DescribeJob,
  result: Descriptions,
  locale?: Locale,
): Partial<PhotoSet> {
  function describe(photo: Photo) {
    if (!awaits(photo, job)) {
      return photo;
    }
    if (!job.was) {
      return fillDescription(photo, job.src, result, locale);
    }
    return locale
      ? { ...photo, alt: result[locale] }
      : withEnglish({ ...photo, alt: result.pt }, result.en);
  }
  return {
    images: data.images.map((slide) => {
      const photo = cover(slide);
      const image = describe(photo);
      return image === photo ? slide : { ...slide, image, alt: image.alt };
    }),
    ...(data.banner && { banner: describe(data.banner) }),
    ...(data.preview && { preview: describe(data.preview) }),
  };
}
