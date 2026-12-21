import { z } from "astro/zod";

import { media } from "./editor/model";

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
export function projectMedia(data: { images: unknown; banner: unknown; preview: unknown }) {
  const images = publicGallery(data.images);
  const banner = media.safeParse(data.banner).data;
  const preview = media.safeParse(data.preview).data;
  const fallback = images[0]?.image ??
    banner ??
    preview ?? { src: "/images/og.png", alt: "a de alma" };
  return { images, banner: banner ?? fallback, preview: preview ?? fallback };
}
