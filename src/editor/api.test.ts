import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { entries, failure, publish, read, save, uploadPhoto } from "./api";
import type { Saved } from "./model";

const saved: Saved = {
  item: { id: "abc", locale: "pt", slug: "about", status: "published", data: { title: "Casa" } },
  _rev: "r1",
};
afterEach(() => {
  vi.unstubAllGlobals();
});
describe("EmDash requests", () => {
  it("only sends draft status on creation and publishes the saved revision explicitly", async () => {
    const mock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ data: saved }))
      .mockResolvedValueOnce(Response.json({ data: { ...saved, _rev: "r2" } }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(Response.json({ data: {} }));
    vi.stubGlobal("fetch", mock);
    const data = { title: "Casa" };
    await save("projects", null, data, "casa");
    const next = await save("pages", saved, data, "");
    await publish("pages", next);
    expect(mock).toHaveBeenNthCalledWith(
      1,
      "/_emdash/api/content/projects",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ data, slug: "casa", locale: "en", status: "draft" }),
      }),
    );
    expect(mock).toHaveBeenNthCalledWith(
      2,
      "/_emdash/api/content/pages/abc?locale=pt",
      expect.objectContaining({ method: "PUT", body: JSON.stringify({ data, _rev: "r1" }) }),
    );
    expect(mock).toHaveBeenNthCalledWith(
      4,
      "/_emdash/api/content/pages/abc/publish?locale=pt",
      expect.objectContaining({ method: "POST", body: JSON.stringify({ _rev: "r2" }) }),
    );
  });
  it.each([
    [401, "UNAUTHORIZED", "sessão"],
    [409, "CONFLICT", "alterada"],
    [409, "ENTRY_LOCKED", "Outra pessoa"],
    [403, "FORBIDDEN", "permissão"],
  ] as const)("surfaces %i %s without overwriting", async (status, code, text) => {
    const mock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValue(Response.json({ error: { code } }, { status }));
    vi.stubGlobal("fetch", mock);
    await expect(publish("pages", saved)).rejects.toThrow(text);
    expect(mock).toHaveBeenCalledTimes(2);
  });
  it("recovers on a later read without repeating a failed write", async () => {
    const mock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("fetch"))
      .mockResolvedValueOnce(Response.json({ data: { items: [saved.item] } }));
    vi.stubGlobal("fetch", mock);
    await expect(publish("pages", saved).catch(failure)).resolves.toContain("ligação");
    expect(await entries("pages")).toEqual([saved.item]);
    expect(mock).toHaveBeenCalledTimes(2);
  });
  it("distinguishes cancellation from a hung upload", async () => {
    const timeout = AbortSignal.timeout(5);
    const spy = vi.spyOn(AbortSignal, "timeout").mockReturnValueOnce(timeout);
    try {
      vi.stubGlobal(
        "fetch",
        (_url: string, { signal }: { signal: AbortSignal }) =>
          new Promise((_, reject) => {
            signal.addEventListener("abort", () => reject(signal.reason));
          }),
      );
      await expect(
        uploadPhoto(new File(["x"], "a.png", { type: "image/png" })).catch(failure),
      ).resolves.toContain("demasiado");
      expect(failure(new DOMException("cancel", "AbortError"))).toContain("cancelado");
    } finally {
      spy.mockRestore();
    }
  });
});

it("rejects a pending draft when EmDash returns only live fields", async () => {
  const item = { ...saved.item, draftRevisionId: "pending" };
  const mock = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ data: { ...saved, item } }))
    .mockResolvedValueOnce(
      Response.json({ data: { ...saved, item: { ...item, liveData: { title: "old" } } } }),
    );
  vi.stubGlobal("fetch", mock);
  await expect(read("pages", item)).rejects.toThrow();
  expect((await read("pages", item)).item.data.title).toBe("Casa");
});
it("never adopts a concurrent revision from a save response", async () => {
  const mock = vi.fn().mockResolvedValueOnce(Response.json({ data: saved }));
  vi.stubGlobal("fetch", mock);
  await expect(save("pages", saved, { title: "Outros" }, "")).rejects.toThrow("não corresponde");
  expect(mock).toHaveBeenCalledTimes(1);
});

it("checks the staged slug and revision before publishing", async () => {
  const mock = vi.fn().mockResolvedValueOnce(new Response(null, { status: 409 }));
  vi.stubGlobal("fetch", mock);
  await expect(publish("pages", saved)).rejects.toThrow("endereço");
  expect(mock).toHaveBeenCalledTimes(1);
  expect(mock).toHaveBeenCalledWith(
    "/editar/prever?tipo=pages&id=abc&idioma=pt&versao=r1&endereco=about&verificar=1",
    expect.objectContaining({ cache: "no-store" }),
  );
});
