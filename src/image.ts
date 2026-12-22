/**
 * Image slots and the delivery-time transform behind them.
 *
 * EmDash cannot convert or crop on upload: the `media:beforeUpload` hook only
 * sees `{ name, type, size }`, and the admin has no cropper. So the framing is
 * enforced here instead, on the way out. Cloudflare resizes each image to its
 * slot, which fixes the aspect ratio whatever was uploaded, and re-encodes it
 * to WebP (or AVIF) for browsers that accept it, falling back to JPEG for
 * those that do not.
 *
 * `gravity=auto` lets Cloudflare pick the salient region until an editor
 * chooses the framing by hand.
 */

/** The size each slot is served at, and so the ratio it is cropped to. */
export const SLOTS = {
  /** Full-bleed image at the foot of a project page. */
  banner: { width: 2476, height: 1416 },
  /** Swiper slides on the project and about pages. */
  carousel: { width: 820, height: 620 },
  /** The card that follows the cursor over the projects table. */
  preview: { width: 270, height: 420 },
} as const;

export type Slot = keyof typeof SLOTS;

/**
 * The part of a photo to keep, from 0 (left, top) to 1 (right, bottom).
 * Cloudflare's `gravity=XxY` and CSS `object-position` divide the cropped-off
 * area in the same proportion, so one value frames a photo in every slot.
 */
export interface Focus {
  x: number;
  y: number;
}

export function objectPosition(focus?: Focus) {
  return focus && `${focus.x * 100}% ${focus.y * 100}%`;
}

/** `/cdn-cgi/image/` needs a Cloudflare zone, so it is absent in development. */
function transforms(url: URL) {
  return import.meta.env.PROD && !url.hostname.endsWith(".workers.dev");
}

/**
 * Rewrite an image URL to be served through Cloudflare's transform. Without
 * it the original is served, so pair this with `objectPosition`.
 */
export function slotImage(src: string, slot: Slot, url: URL, focus?: Focus): string {
  if (!transforms(url)) {
    return src;
  }
  const { width, height } = SLOTS[slot];
  const gravity = focus ? `${focus.x}x${focus.y}` : "auto";
  const options = `format=auto,width=${width},height=${height},fit=cover,gravity=${gravity}`;
  return `/cdn-cgi/image/${options}${src}`;
}

/** The whole photo at screen size, for framing it without loading the original. */
export function wholeImage(src: string, url: URL): string {
  return transforms(url) ? `/cdn-cgi/image/format=auto,width=1200,fit=scale-down${src}` : src;
}
