import { afterEach, expect, it, vi } from "vite-plus/test";

import { slotImage, wholeImage } from "./image";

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
