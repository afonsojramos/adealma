import { uploadSize } from "../image";
import type { Slot } from "../image";

const LARGEST = 80 * 1024 * 1024;
const QUALITY = 0.85;
/** Formats the site can store without converting them first. */
const STORED = new Set(["image/jpeg", "image/png", "image/webp", "image/avif"]);

/** Names an error about the file itself, which sending it again cannot fix. */
export const refusal = "RefusedFile";
function refused(message: string) {
  return Object.assign(new Error(message), { name: refusal });
}

function encode(canvas: HTMLCanvasElement, type: string) {
  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, type, QUALITY);
  });
}

/**
 * Shrink and compress a photo on the device, before it is sent. This also drops
 * the camera's metadata, including where the photo was taken.
 */
export async function prepared(file: File, slot: Slot): Promise<File> {
  if (!file.type.startsWith("image/") && !/\.hei[cf]$/i.test(file.name)) {
    throw refused("Este ficheiro não é uma fotografia.");
  }
  if (file.size > LARGEST) {
    throw refused("Escolha uma fotografia com menos de 80 MB.");
  }
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw refused("Não foi possível abrir esta fotografia. Exporte-a em JPEG.");
  }
  try {
    const size = uploadSize(slot, bitmap.width, bitmap.height);
    const canvas = Object.assign(document.createElement("canvas"), size);
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("Não foi possível preparar a fotografia. Tente novamente.");
    }
    context.imageSmoothingQuality = "high";
    context.drawImage(bitmap, 0, 0, size.width, size.height);
    let blob = await encode(canvas, "image/webp");
    // Safari cannot write WebP and returns a much larger PNG instead.
    if (blob?.type !== "image/webp") {
      blob = await encode(canvas, "image/jpeg");
    }
    if (!blob) {
      throw new Error("Não foi possível preparar a fotografia. Tente novamente.");
    }
    if (size.width === bitmap.width && blob.size >= file.size && STORED.has(file.type)) {
      return file;
    }
    const extension = blob.type === "image/webp" ? ".webp" : ".jpg";
    return new File([blob], file.name.replace(/\.[^.]*$/, "") + extension, { type: blob.type });
  } finally {
    bitmap.close();
  }
}
