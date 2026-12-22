import { z } from "astro/zod";

import type { Locale } from "../i18n/ui";
import type { PhotoSet } from "./gallery";
import type { Photo, Slide } from "./model";
import { cover } from "./model";

const sentence = z
  .string()
  .trim()
  .min(1)
  .max(240)
  .regex(/^[^<>\r\n]+$/);
export const descriptions = z.object({ pt: sentence, en: sentence });
export type Descriptions = z.infer<typeof descriptions>;

export async function describePhoto(src: string, signal: AbortSignal) {
  const endpoint = "/editar/descrever?imagem=" + encodeURIComponent(src);
  const options: RequestInit = {
    method: "POST",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.any([signal, AbortSignal.timeout(16_000)]),
  };
  let response = await fetch(endpoint, options);
  // A transient model failure can recover without a second upload. Both
  // attempts share the same deadline. Leave quota and permission errors alone.
  if (response.status === 502 || response.status === 503) {
    response = await fetch(endpoint, options);
  }
  if (!response.ok) {
    throw new Error("Não foi possível gerar a descrição.");
  }
  return descriptions.parse(await response.json());
}

// Start as soon as a photo is stored, so saving rarely has to wait. A failure
// is forgotten and tried again on the next save.
const pending = new Map<string, Promise<Descriptions>>();
export function describe(src: string) {
  const started = pending.get(src);
  if (started) {
    return started;
  }
  const request = describePhoto(src, new AbortController().signal);
  pending.set(src, request);
  request.catch(() => pending.delete(src));
  return request;
}

/** Older photos carry the project name, which says nothing about the picture. */
function lacksAlt(photo: Photo, title: string) {
  const alt = photo.alt.trim().toLowerCase();
  return !alt || !!photo.meta?.altFallback || alt === title.trim().toLowerCase();
}
/** Only projects keep both languages on one photo. */
const lacksEnglish = (photo: Photo, locale?: Locale) => !locale && !photo.meta?.altEn?.trim();

/** Whether a title still stands in for a description that could not be written. */
export function hasPlaceholder({ images, banner, preview }: PhotoSet) {
  return [...images.map(cover), banner, preview].some((photo) => photo?.meta?.altFallback);
}

const DEADLINE = 20_000;
const AT_ONCE = 3;
/**
 * Give every photo a description before saving. Nobody sees these in the
 * editor, so a photo the model cannot describe in time takes the title instead
 * of holding up the save.
 */
export async function withDescriptions<T extends PhotoSet>(
  data: T,
  title: string,
  locale?: Locale,
): Promise<T> {
  // EmDash keeps a gallery description on both the row and its image. Use
  // whichever one somebody wrote before asking the model.
  function written(slide: Slide): Photo {
    const photo = cover(slide);
    return lacksAlt(photo, title) && !lacksAlt(slide.image, title) ? slide.image : photo;
  }
  const photos = [...data.images.map(written), data.banner, data.preview];
  const waiting = new Set(
    photos.flatMap((photo) =>
      photo && (lacksAlt(photo, title) || lacksEnglish(photo, locale)) ? [photo.src] : [],
    ),
  );
  if (!waiting.size && data.images.every((slide) => written(slide).alt === slide.alt)) {
    return data;
  }
  const results = new Map<string, Descriptions>();
  const queue = waiting.values();
  let expired = false;
  async function work() {
    for (const src of queue) {
      if (expired) {
        return;
      }
      const result = await describe(src).catch(() => null);
      if (result) {
        results.set(src, result);
      }
    }
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    Promise.all(Array.from({ length: AT_ONCE }, work)),
    new Promise((resolve) => {
      timer = setTimeout(resolve, DEADLINE);
    }),
  ]);
  clearTimeout(timer);
  expired = true;

  function fill(photo: Photo): Photo {
    const result = results.get(photo.src);
    const missing = lacksAlt(photo, title);
    if (!result) {
      return missing
        ? { ...photo, alt: photo.alt.trim() || title, meta: { ...photo.meta, altFallback: true } }
        : photo;
    }
    // Fill each language on its own. One written by hand always stays.
    const alt = missing ? result[locale ?? "pt"] : photo.alt;
    const meta = { ...photo.meta, altFallback: undefined };
    return lacksEnglish(photo, locale)
      ? { ...photo, alt, meta: { ...meta, altEn: result.en } }
      : { ...photo, alt, meta };
  }
  return {
    ...data,
    images: data.images.map((slide) => {
      const image = fill(written(slide));
      return { ...slide, image, alt: image.alt };
    }),
    ...(data.banner && { banner: fill(data.banner) }),
    ...(data.preview && { preview: fill(data.preview) }),
  };
}
