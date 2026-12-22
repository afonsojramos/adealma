import { afterEach, expect, it, vi } from "vite-plus/test";

import { projectMedia } from "../public-media";
import { describe, describePhoto, hasPlaceholder, withDescriptions } from "./descriptions";

const src = "/_emdash/api/media/file/casa.webp";
const result = { pt: "Janela aberta.", en: "Open window." };
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const file = (id: string) => "/_emdash/api/media/file/" + id + ".webp";
const slide = (id: string, alt = "") => ({ image: { src: file(id), alt }, alt });
const answer = (url: string) => decodeURIComponent(url).replaceAll(/.*file\/|\.webp$/g, "");

it("describes blank photos and ones that only carry the title, in both languages", async () => {
  const fetcher = vi.fn((url: string) =>
    Promise.resolve(Response.json({ pt: "PT " + answer(url), en: "EN " + answer(url) })),
  );
  vi.stubGlobal("fetch", fetcher);
  const data = {
    images: [
      slide("d1"),
      { image: { src: file("d2"), alt: "", meta: { altEn: "By hand" } }, alt: "Escrita à mão" },
      slide("d1"),
    ],
    banner: { src: file("d3"), alt: "casa nova", meta: { focus: { x: 0, y: 1 } } },
    preview: { src: file("d4"), alt: "Pátio", meta: { altEn: "Courtyard" } },
  };
  const next = await withDescriptions(data, "Casa Nova");
  expect(next.images.map(({ alt }) => alt)).toEqual(["PT d1", "Escrita à mão", "PT d1"]);
  expect(next.images[1].image).toMatchObject({ meta: { altEn: "By hand" } });
  expect(next.banner).toMatchObject({ alt: "PT d3", meta: { altEn: "EN d3", focus: { y: 1 } } });
  expect(next.preview).toEqual(data.preview);
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(projectMedia(next, "en").images[0].alt).toBe("EN d1");
  // Nothing is left to describe, so saving again costs nothing.
  expect(await withDescriptions(next, "Casa Nova")).toBe(next);
});

it("never replaces a description that someone wrote, in either language", async () => {
  vi.stubGlobal("fetch", () => Promise.resolve(Response.json(result)));
  const data = {
    images: [
      { image: { src: file("k1"), alt: "Guardada na imagem", meta: { altEn: "Kept" } }, alt: "" },
      { image: { src: file("k2"), alt: "Pátio" }, alt: "Pátio" },
    ],
    banner: { src: file("k3"), alt: "Casa", meta: { altEn: "Written by hand" } },
  };
  const next = await withDescriptions(data, "Casa");
  expect(next.images[0]).toMatchObject({
    alt: "Guardada na imagem",
    image: { meta: { altEn: "Kept" } },
  });
  expect(next.images[1]).toMatchObject({ alt: "Pátio", image: { meta: { altEn: result.en } } });
  expect(next.banner).toMatchObject({ alt: result.pt, meta: { altEn: "Written by hand" } });
});

const written = (id: string) => ({
  src: file(id),
  alt: "Escrita",
  meta: { altEn: "Written" },
});
it("finds a written description on either the row or its image", async () => {
  const fetcher = vi.fn(() => Promise.resolve(Response.json(result)));
  vi.stubGlobal("fetch", fetcher);
  const next = await withDescriptions(
    {
      images: [
        { image: written("w1"), alt: "Casa" },
        { image: written("w2"), alt: "" },
      ],
    },
    "Casa",
  );
  expect(next.images.map((row) => [row.alt, row.image.alt, row.image.meta?.altEn])).toEqual([
    ["Escrita", "Escrita", "Written"],
    ["Escrita", "Escrita", "Written"],
  ]);
  expect(fetcher).not.toHaveBeenCalled();
});

it("starts nothing new once the save has stopped waiting", async () => {
  vi.useFakeTimers();
  try {
    const fetcher = vi.fn(
      () =>
        new Promise((resolve) => {
          setTimeout(() => resolve(Response.json(result)), 15_000);
        }),
    );
    vi.stubGlobal("fetch", fetcher);
    const images = Array.from({ length: 9 }, (_, i) => slide("n" + i));
    const saving = withDescriptions({ images }, "Casa");
    await vi.advanceTimersByTimeAsync(20_000);
    await saving;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetcher).toHaveBeenCalledTimes(6);
  } finally {
    vi.useRealTimers();
  }
});

it("uses the page's own language", async () => {
  vi.stubGlobal("fetch", () => Promise.resolve(Response.json(result)));
  const next = await withDescriptions({ images: [slide("p1")] }, "About", "en");
  expect(next.images[0].alt).toBe(result.en);
});

it("never blocks saving on the model, and tries again on the next save", async () => {
  const fetcher = vi.fn(() => Promise.resolve(new Response(null, { status: 429 })));
  vi.stubGlobal("fetch", fetcher);
  const first = await withDescriptions({ images: [slide("f1")] }, "Casa");
  expect(first.images[0]).toMatchObject({ alt: "Casa", image: { meta: { altFallback: true } } });
  expect(hasPlaceholder(first)).toBe(true);
  vi.stubGlobal("fetch", () => Promise.resolve(Response.json(result)));
  const second = await withDescriptions(first, "Casa com outro nome");
  expect(second.images[0].alt).toBe(result.pt);
  expect(hasPlaceholder(second)).toBe(false);
  expect(second.images[0].image).not.toHaveProperty("meta.altFallback", true);
});

it("stops waiting for a hung model and keeps what did arrive", async () => {
  vi.useFakeTimers();
  try {
    vi.stubGlobal("fetch", (url: string) =>
      url.includes("h1") ? Promise.race<Response>([]) : Promise.resolve(Response.json(result)),
    );
    const saving = withDescriptions({ images: [slide("h1"), slide("h2")] }, "Casa");
    await vi.advanceTimersByTimeAsync(20_000);
    expect((await saving).images.map(({ alt }) => alt)).toEqual(["Casa", result.pt]);
  } finally {
    vi.useRealTimers();
  }
});

it("shares one request between an upload and the save that follows", async () => {
  const fetcher = vi.fn(() => Promise.resolve(Response.json(result)));
  vi.stubGlobal("fetch", fetcher);
  await Promise.all([describe(file("s1")), withDescriptions({ images: [slide("s1")] }, "Casa")]);
  expect(fetcher).toHaveBeenCalledTimes(1);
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
