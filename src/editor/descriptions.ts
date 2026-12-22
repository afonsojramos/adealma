import { z } from "astro/zod";

import type { Locale } from "../i18n/ui";
import type { Photo } from "./model";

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

export function withEnglish(photo: Photo, altEn: string): Photo {
  return { ...photo, meta: { ...photo.meta, altEn } };
}

// Match by immutable file path, since the editor may have moved or removed
// photos, chosen a crop or typed a description while the model was running.
export function fillDescription(photo: Photo, src: string, result: Descriptions, locale?: Locale) {
  if (photo.src !== src || photo.alt.trim()) {
    return photo;
  }
  if (locale) {
    return { ...photo, alt: result[locale] };
  }
  return withEnglish({ ...photo, alt: result.pt }, photo.meta?.altEn?.trim() || result.en);
}
