import { afterEach, expect, it, vi } from "vite-plus/test";

import { projectMedia } from "../public-media";
import { describePhoto, fillDescription, withEnglish } from "./descriptions";
import { editableValues, editProject, pinned, projectData, projectFields } from "./model";

const src = "/_emdash/api/media/file/casa.webp";
const blank = { src, alt: "", meta: { storageKey: "casa.webp" } };
const result = { pt: "Janela aberta.", en: "Open window." };
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("keeps English corrections through covers, custom crops and save comparisons", () => {
  const image = fillDescription(blank, src, result);
  expect(image.meta?.storageKey).toBe("casa.webp");
  const saved = projectData(projectFields.parse({ images: [{ image, alt: image.alt }] }));
  const custom = { ...saved, banner: withEnglish(image, "Window overlooking the garden.") };
  expect(editProject(custom).banner).toEqual(pinned(custom.banner));
  expect(editProject(custom).preview).toBeUndefined();
  expect(editableValues("projects", custom)).not.toEqual(editableValues("projects", saved));
  const en = projectMedia(custom, "en");
  expect(en.images[0].alt).toBe(result.en);
  expect(en.preview.alt).toBe(result.en);
  expect(en.banner.alt).toBe("Window overlooking the garden.");
  const pt = projectMedia(custom, "pt");
  expect([pt.images[0].alt, pt.preview.alt, pt.banner.alt]).toEqual([
    result.pt,
    result.pt,
    result.pt,
  ]);
});

it("uses the current About language and leaves other photos and manual edits alone", () => {
  expect(fillDescription(blank, src, result, "en")).toEqual({ ...blank, alt: result.en });
  expect(fillDescription(blank, src, result, "pt")).toEqual({ ...blank, alt: result.pt });
  expect(fillDescription(blank, src + "2", result)).toBe(blank);
  const manual = { ...blank, alt: "Pátio." };
  expect(fillDescription(manual, src, result)).toBe(manual);
  expect(fillDescription(withEnglish(blank, "Manual"), src, result).meta?.altEn).toBe("Manual");
});

it("recovers from one transient failure without repeating the upload", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(new Response(null, { status: 502 }))
    .mockResolvedValueOnce(Response.json(result));
  vi.stubGlobal("fetch", fetcher);
  expect(await describePhoto(src, new AbortController().signal)).toEqual(result);
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(fetcher).toHaveBeenCalledWith(
    "/editar/descrever?imagem=" + encodeURIComponent(src),
    expect.objectContaining({ method: "POST" }),
  );
});
it.each([
  [403, 1],
  [429, 1],
  [503, 2],
])("bounds retries for %i", async (status, times) => {
  const fetcher = vi.fn().mockResolvedValue(new Response(null, { status }));
  vi.stubGlobal("fetch", fetcher);
  await expect(describePhoto(src, new AbortController().signal)).rejects.toThrow();
  expect(fetcher).toHaveBeenCalledTimes(times);
});
it.each(["TimeoutError", "AbortError"])("stops a hung request on %s", async (name) => {
  const budget = new AbortController();
  const caller = new AbortController();
  vi.spyOn(AbortSignal, "timeout").mockReturnValue(budget.signal);
  vi.stubGlobal(
    "fetch",
    (_url: string, { signal }: { signal: AbortSignal }) =>
      new Promise((_, reject) => {
        signal.addEventListener("abort", () => reject(signal.reason));
      }),
  );
  const pending = describePhoto(src, caller.signal);
  if (name === "TimeoutError") {
    budget.abort(new DOMException("timeout", name));
  } else {
    caller.abort();
  }
  await expect(pending).rejects.toMatchObject({ name });
});
