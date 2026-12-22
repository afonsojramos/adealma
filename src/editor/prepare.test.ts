import { afterEach, expect, it, vi } from "vite-plus/test";

import { prepared, refusal } from "./prepare";

const close = vi.fn();
function browser(width: number, height: number, webp = true) {
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({ drawImage: vi.fn(), fillRect: vi.fn() }),
    // Safari ignores a type it cannot write and returns PNG.
    toBlob: (done: (blob: Blob) => void, type: string) =>
      done(
        new Blob(["redrawn copy"], { type: type === "image/webp" && !webp ? "image/png" : type }),
      ),
  };
  vi.stubGlobal("document", { createElement: () => canvas });
  vi.stubGlobal("createImageBitmap", () => Promise.resolve({ width, height, close }));
  return canvas;
}
afterEach(() => {
  vi.unstubAllGlobals();
  close.mockClear();
});

it("never sends the original, even when it is already small enough", async () => {
  browser(820, 1260);
  const original = new File(["GPS"], "rua.jpg", { type: "image/jpeg" });
  const sent = await prepared(original, "carousel");
  expect(sent).not.toBe(original);
  expect(await sent.text()).toBe("redrawn copy");
  expect([sent.name, sent.type]).toEqual(["rua.webp", "image/webp"]);
  expect(close).toHaveBeenCalledTimes(1);
});

it("shrinks a phone photo and falls back to JPEG where WebP is missing", async () => {
  const canvas = browser(3024, 4032, false);
  const sent = await prepared(new File(["x"], "IMG_1.HEIC", { type: "" }), "carousel");
  expect([canvas.width, canvas.height]).toEqual([1640, 2187]);
  expect([sent.name, sent.type]).toEqual(["IMG_1.jpg", "image/jpeg"]);
});

it("refuses files that are not photos or cannot be opened", async () => {
  browser(1, 1);
  await expect(prepared(new File(["x"], "a.pdf"), "banner")).rejects.toMatchObject({
    name: refusal,
  });
  vi.stubGlobal("createImageBitmap", () => Promise.reject(new Error("decode")));
  const broken = new File(["x"], "a.heic", { type: "image/heic" });
  await expect(prepared(broken, "banner")).rejects.toMatchObject({ name: refusal });
});
