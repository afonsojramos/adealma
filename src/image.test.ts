import { afterEach, expect, it, vi } from "vite-plus/test";

import { slotImage, uploadSize, wholeImage } from "./image";

const src = "/_emdash/api/media/file/a.webp";
const site = new URL("https://adealma.pt/pt");
afterEach(() => {
  vi.unstubAllEnvs();
});

it("crops automatically until a framing is chosen", () => {
  vi.stubEnv("PROD", true);
  expect(slotImage(src, "carousel", site)).toBe(
    "/cdn-cgi/image/format=auto,width=820,height=620,fit=cover,gravity=auto" + src,
  );
  expect(slotImage(src, "carousel", site, { x: 0.5, y: 0.25 })).toContain("gravity=0.5x0.25/");
});

it("serves originals where the transform route is missing", () => {
  vi.stubEnv("PROD", true);
  const preview = new URL("https://x.workers.dev/");
  expect(slotImage(src, "banner", preview, { x: 0, y: 1 })).toBe(src);
  expect(wholeImage(src, preview)).toBe(src);
});

it("shrinks uploads to what their place needs, whatever their shape", () => {
  // A 12 MP phone photo, upright and on its side.
  expect(uploadSize("carousel", 3024, 4032)).toEqual({ width: 1640, height: 2187 });
  expect(uploadSize("banner", 4032, 3024)).toEqual({ width: 2476, height: 1857 });
  expect(uploadSize("preview", 4032, 3024)).toEqual({ width: 1680, height: 1260 });
  // Files the studio already prepared keep their size.
  expect(uploadSize("carousel", 820, 1260)).toEqual({ width: 820, height: 1260 });
  expect(uploadSize("banner", 2476, 1416)).toEqual({ width: 2476, height: 1416 });
});
