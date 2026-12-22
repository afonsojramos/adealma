import type { Focus } from "../image";
import type { Photo, Slide } from "./model";

/** The two photos a project shows outside its gallery. Each is uploaded on its own. */
export type MainSlot = "banner" | "preview";
export interface PhotoSet {
  images: Array<Slide>;
  banner?: Photo | null;
  preview?: Photo | null;
}

/** Uploads finish while someone is typing, so each edit starts from the latest data. */
type Next<T> = Partial<T> | ((data: T) => Partial<T>);
export type Change<T> = (next: Next<T>) => void;
export function patched<T extends object>(data: T, next: Next<T>): T {
  return { ...data, ...(typeof next === "function" ? next(data) : next) };
}

export interface Upload {
  id: string;
  file: File;
  slot?: MainSlot;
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

/** EmDash reuses one file for identical uploads, so a path alone can repeat. */
export function photoKeys(images: Array<Slide>) {
  const seen = new Map<string, number>();
  return images.map(({ image: { src } }) => {
    const count = seen.get(src) ?? 0;
    seen.set(src, count + 1);
    return src + "#" + count;
  });
}

export function withFocus(photo: Photo, focus: Focus | undefined): Photo {
  return { ...photo, meta: { ...photo.meta, focus } };
}
