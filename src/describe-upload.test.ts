import { describe, expect, it, vi } from "vite-plus/test";

import { describeUpload } from "./describe-upload";
import { describePhoto } from "./editor/descriptions";

const src = "/_emdash/api/media/file/photo-1.avif";
const origin = "https://adealma.pt";
const alt = { pt: "Entrada da casa.", en: "Entrance to the house." };

function request(path = src, from = origin, signal?: AbortSignal) {
  return new Request(origin + "/editar/descrever?imagem=" + encodeURIComponent(path), {
    method: "POST",
    headers: { Origin: from },
    signal,
  });
}
function bindings() {
  const get = vi.fn().mockResolvedValue({ size: 4000, body: new ReadableStream<Uint8Array>() });
  const image = vi.fn(() => new Response("YWJj").body);
  const output = vi.fn().mockResolvedValue({ image });
  const transform = vi.fn().mockReturnValue({ output });
  const input = vi.fn().mockReturnValue({ transform });
  const run = vi
    .fn()
    .mockResolvedValue(Response.json({ choices: [{ message: { content: JSON.stringify(alt) } }] }));
  return { MEDIA: { get }, IMAGES: { input }, AI: { run }, transform, output, image };
}

describe("Photo descriptions", () => {
  it("only lets the same-origin editorial team request a description", async () => {
    const env = bindings();
    for (const role of [undefined, 30]) {
      expect((await describeUpload(request(), role, env)).status).toBe(403);
    }
    for (const from of ["", "https://example.com"]) {
      expect((await describeUpload(request(src, from), 50, env)).status).toBe(403);
    }
    expect(env.MEDIA.get).not.toHaveBeenCalled();
  });

  it.each([
    "https://example.com/x.jpg",
    src + "/../x.png",
    src + ".svg",
    src + "?q",
    src + "a".repeat(300) + ".jpg",
  ])("rejects %s before storage access", async (path) => {
    const env = bindings();
    expect((await describeUpload(request(path), 40, env)).status).toBe(400);
    expect(env.MEDIA.get).not.toHaveBeenCalled();
  });
  it("retries a truncated response body once and uses the next description", async () => {
    const env = bindings();
    env.AI.run.mockResolvedValueOnce(new Response('{"choices":['));
    vi.stubGlobal("fetch", (url: string) =>
      describeUpload(
        new Request(new URL(url, origin), { method: "POST", headers: { Origin: origin } }),
        40,
        env,
      ),
    );
    try {
      await expect(describePhoto(src, new AbortController().signal)).resolves.toEqual(alt);
      expect(env.AI.run).toHaveBeenCalledTimes(2);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it.each([403, 429])("does not repeat processing after Workers AI returns %i", async (status) => {
    const env = bindings();
    env.AI.run.mockResolvedValue(new Response(null, { status }));
    vi.stubGlobal("fetch", (url: string) =>
      describeUpload(
        new Request(new URL(url, origin), { method: "POST", headers: { Origin: origin } }),
        40,
        env,
      ),
    );
    try {
      await expect(describePhoto(src, new AbortController().signal)).rejects.toThrow();
      expect(env.AI.run).toHaveBeenCalledTimes(1);
      expect(env.transform).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it.each(["R2", "Images"])("bounds a stalled %s operation before inference", async (stage) => {
    const env = bindings();
    const budget = new AbortController();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValueOnce(budget.signal);
    const stalled = stage === "R2" ? env.MEDIA.get : env.output;
    stalled.mockImplementationOnce(() => {
      queueMicrotask(() => budget.abort());
      return new Promise(() => {});
    });
    try {
      expect((await describeUpload(request(), 40, env)).status).toBe(504);
      expect(env.AI.run).not.toHaveBeenCalled();
      expect(env.image).not.toHaveBeenCalled();
    } finally {
      timeout.mockRestore();
    }
  });
  it("stops a cancelled request before reading the image", async () => {
    const env = bindings();
    expect((await describeUpload(request(src, origin, AbortSignal.abort()), 40, env)).status).toBe(
      499,
    );
    expect(env.MEDIA.get).not.toHaveBeenCalled();
  });

  it("sends a bounded JPEG of the R2 object to the vision model", async () => {
    const env = bindings();
    const response = await describeUpload(request(), 40, env);
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(await response.json()).toEqual(alt);
    expect(env.MEDIA.get).toHaveBeenCalledWith("photo-1.avif");
    expect(env.transform).toHaveBeenCalledWith({ width: 768, height: 768, fit: "scale-down" });
    expect(env.output).toHaveBeenCalledWith({ format: "image/jpeg", quality: 80 });
    expect(env.image).toHaveBeenCalledWith({ encoding: "base64" });
    expect(JSON.stringify(env.AI.run.mock.calls)).toContain("data:image/jpeg;base64,YWJj");
  });
  it("skips missing and oversized files", async () => {
    const env = bindings();
    env.MEDIA.get.mockResolvedValueOnce(null).mockResolvedValueOnce({ size: 51 * 1024 * 1024 });
    for (const status of [404, 413]) {
      expect((await describeUpload(request(), 50, env)).status).toBe(status);
    }
    expect(env.IMAGES.input).not.toHaveBeenCalled();
    expect(env.AI.run).not.toHaveBeenCalled();
  });
  it("does not return malformed text or provider errors", async () => {
    for (const content of [
      "no",
      "{}",
      JSON.stringify({ ...alt, pt: " " }),
      JSON.stringify({ ...alt, en: "<b>hi</b>" }),
      JSON.stringify({ ...alt, en: "a".repeat(241) }),
    ]) {
      const env = bindings();
      env.AI.run.mockResolvedValueOnce(Response.json({ choices: [{ message: { content } }] }));
      const response = await describeUpload(request(), 40, env);
      expect(response.status).toBe(502);
      expect(await response.text()).toBe("");
    }
    const env = bindings();
    env.AI.run.mockRejectedValueOnce(new Error("provider"));
    expect((await describeUpload(request(), 50, env)).status).toBe(500);
  });
});
