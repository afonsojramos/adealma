import { uploadSize } from "../image";
import type { Slot } from "../image";

const LARGEST = 80 * 1024 * 1024;
/** JPEG needs stronger compression to stay near WebP's size. */
const QUALITY = { "image/webp": 0.85, "image/jpeg": 0.72 };

/** Names an error about the file itself, which sending it again cannot fix. */
export const refusal = "RefusedFile";
function refused(message: string) {
  return Object.assign(new Error(message), { name: refusal });
}

function encode(canvas: HTMLCanvasElement, type: keyof typeof QUALITY) {
  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, type, QUALITY[type]);
  });
}

/**
 * Shrink and compress a photo on the device, before it is sent. Always send the
 * redrawn copy, even when it is no smaller: anyone can open a stored file, and
 * the original can say where the photo was taken.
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
    // JPEG has no transparency and would turn it black.
    context.fillStyle = "#fff";
    context.fillRect(0, 0, size.width, size.height);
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
    const extension = blob.type === "image/webp" ? ".webp" : ".jpg";
    return new File([blob], file.name.replace(/\.[^.]*$/, "") + extension, { type: blob.type });
  } finally {
    bitmap.close();
  }
}
