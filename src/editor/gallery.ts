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

/**
 * Fill every photo of a file that has no text, or replace the text of one photo
 * while it still reads the same.
 */
export interface DescribeJob {
  src: string;
  replace?: { alt: string; altEn: string | undefined; slot?: CropSlot };
}

export interface Upload {
  id: string;
  file: File;
  slot?: CropSlot;
  error?: string;
  /** A file the site can never accept, so sending it again would not help. */
  refused?: boolean;
}

/** Queue failed uploads behind the current one, which must keep its place and identity. */
export function requeued(uploads: Array<Upload>, id?: string) {
  const again = (row: Upload) => !!row.error && !row.refused && (!id || row.id === id);
  return [
    ...uploads.filter((row) => !again(row)),
    ...uploads.flatMap((row) => (again(row) ? [{ ...row, error: undefined }] : [])),
  ];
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

/** Change one property of the latest photo, never a copy from an earlier render. */
export type EditPhoto = (photo: Photo) => Photo;

/** Edit a gallery photo, along with any slot that still shows the same version of it. */
export function editSlide(data: PhotoSet, index: number, edit: EditPhoto): Partial<PhotoSet> {
  const slide = data.images[index];
  const before = cover(slide);
  const photo = edit(before);
  const follow = (slot: Photo) => (sameImage(slot, before) ? edit(slot) : slot);
  return {
    images: data.images.with(index, { ...slide, image: photo, alt: photo.alt }),
    ...(data.banner && { banner: follow(data.banner) }),
    ...(data.preview && { preview: follow(data.preview) }),
  };
}

export function pinned(photo: Photo): Photo {
  return { ...photo, meta: { ...photo.meta, pinned: true } };
}

/** The photo a slot shows: its own, or the first in the gallery. */
export function slotPhoto(data: PhotoSet, slot: CropSlot): Photo | undefined {
  return data[slot] ?? (data.images.length ? cover(data.images[0]) : undefined);
}

export function editSlot(data: PhotoSet, slot: CropSlot, edit: EditPhoto): Partial<PhotoSet> {
  const photo = slotPhoto(data, slot);
  return photo ? { [slot]: pinned(edit(photo)) } : {};
}

export function withFocus(photo: Photo, focus: Focus | undefined): Photo {
  return { ...photo, meta: { ...photo.meta, focus } };
}

export function photosIn(data: PhotoSet) {
  return [...data.images.map(cover), data.banner, data.preview].filter((photo) => !!photo);
}

const unchanged = (photo: Photo, { src, replace }: DescribeJob) =>
  photo.src === src && photo.alt === replace?.alt && photo.meta?.altEn === replace.altEn;
const isBlank = (photo: Photo, src: string) => photo.src === src && !photo.alt.trim();

/** A job is over once someone has typed, removed or replaced every photo it was for. */
export function isWanted(data: PhotoSet, job: DescribeJob) {
  if (!job.replace) {
    return photosIn(data).some((photo) => isBlank(photo, job.src));
  }
  const { slot } = job.replace;
  const photos = slot ? [data[slot]] : data.images.map(cover);
  return photos.some((photo) => !!photo && unchanged(photo, job));
}

export function applyDescription(
  data: PhotoSet,
  job: DescribeJob,
  result: Descriptions,
  locale?: Locale,
): Partial<PhotoSet> {
  const { replace, src } = job;
  if (replace) {
    const edit: EditPhoto = (photo) =>
      locale
        ? { ...photo, alt: result[locale] }
        : withEnglish({ ...photo, alt: result.pt }, result.en);
    if (replace.slot) {
      return isWanted(data, job) ? editSlot(data, replace.slot, edit) : {};
    }
    const index = data.images.findIndex((slide) => unchanged(cover(slide), job));
    return index === -1 ? {} : editSlide(data, index, edit);
  }
  const fill: EditPhoto = (photo) => fillDescription(photo, src, result, locale);
  return {
    images: data.images.map((slide) => {
      const photo = cover(slide);
      const image = fill(photo);
      return image === photo ? slide : { ...slide, image, alt: image.alt };
    }),
    ...(data.banner && { banner: fill(data.banner) }),
    ...(data.preview && { preview: fill(data.preview) }),
  };
}
