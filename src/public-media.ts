import { z } from "astro/zod";

import { media } from "./editor/model";
import type { Photo } from "./editor/model";
import type { Locale } from "./i18n/ui";

const slide = z.object({ image: media, alt: z.string().nullish() });

// A missing file reference affects only its own slot. Keep the rest of the
// published gallery and text, even when an admin has used another provider.
export function publicGallery(rows: unknown) {
  if (!Array.isArray(rows)) {
    return [];
  }
  return rows.flatMap((row) => {
    const result = slide.safeParse(row);
    return result.success
      ? [{ image: result.data.image, alt: result.data.alt ?? result.data.image.alt }]
      : [];
  });
}
export function projectMedia(
  data: { images: unknown; banner: unknown; preview: unknown },
  locale: Locale = "en",
) {
  function localizedAlt(photo: Photo, alt = photo.alt) {
    const english = photo.meta?.altEn?.trim();
    return locale === "en" && english ? english : alt;
  }
  function crop(value: unknown) {
    const photo = media.safeParse(value).data;
    return photo && { ...photo, alt: localizedAlt(photo) };
  }
  const images = publicGallery(data.images).map(({ image, alt }) => ({
    image: { ...image, alt: localizedAlt(image) },
    alt: localizedAlt(image, alt),
  }));
  const banner = crop(data.banner);
  const preview = crop(data.preview);
  const fallback = images[0]?.image ??
    banner ??
    preview ?? { src: "/images/og.png", alt: "a de alma" };
  return { images, banner: banner ?? fallback, preview: preview ?? fallback };
}
