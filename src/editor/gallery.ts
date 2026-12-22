import type { Locale } from "../i18n/ui";
import type { Focus } from "../image";
import type { Descriptions } from "./descriptions";
import { fillDescription, withEnglish } from "./descriptions";
import type { Photo, Slide } from "./model";
import { cover, pinned, sameImage } from "./model";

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

/** A slot, or a position in the gallery. One file can appear in several places. */
export type Place = CropSlot | number;

/**
 * Fill every photo of a file that has no text, or replace the text in one place
 * while it still reads the same.
 */
export interface DescribeJob {
  id: string;
  src: string;
  replace?: { alt: string; altEn: string | undefined; place: Place };
}

/** Keep each replacement on its photo when gallery positions change. */
export function relocated(jobs: Array<DescribeJob>, to: (index: number) => number | null) {
  return jobs.flatMap((job) => {
    const { replace } = job;
    if (typeof replace?.place !== "number") {
      return [job];
    }
    const place = to(replace.place);
    return place === null ? [] : [{ ...job, replace: { ...replace, place } }];
  });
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

function photoAt(data: PhotoSet, place: Place) {
  if (typeof place !== "number") {
    return data[place];
  }
  const slide = data.images.at(place);
  return slide && cover(slide);
}

export function photosIn(data: PhotoSet) {
  return [...data.images.keys(), "banner" as const, "preview" as const].flatMap((place) => {
    const photo = photoAt(data, place);
    return photo ? [{ photo, place }] : [];
  });
}

/** A job is over once someone has typed, removed or replaced every photo it was for. */
export function isWanted(data: PhotoSet, job: DescribeJob) {
  const { replace, src } = job;
  if (!replace) {
    return photosIn(data).some(({ photo }) => photo.src === src && !photo.alt.trim());
  }
  const photo = photoAt(data, replace.place);
  return photo?.src === src && photo.alt === replace.alt && photo.meta?.altEn === replace.altEn;
}

/** Whether a job is about to write the description shown in this place. */
export function isDescribing(data: PhotoSet, jobs: Array<DescribeJob>, place: Place) {
  const photo = photoAt(data, place);
  return jobs.some((job) =>
    job.replace
      ? job.replace.place === place && isWanted(data, job)
      : photo?.src === job.src && !photo.alt.trim(),
  );
}

export function applyDescription(
  data: PhotoSet,
  job: DescribeJob,
  result: Descriptions,
  locale?: Locale,
): Partial<PhotoSet> {
  const { replace, src } = job;
  if (replace) {
    if (!isWanted(data, job)) {
      return {};
    }
    const { place } = replace;
    const edit: EditPhoto = (photo) =>
      locale
        ? { ...photo, alt: result[locale] }
        : withEnglish({ ...photo, alt: result.pt }, result.en);
    return typeof place === "number" ? editSlide(data, place, edit) : editSlot(data, place, edit);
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
