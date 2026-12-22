import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { entries, failure, fileProblem, publish, read, save, uploadPhoto } from "./api";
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
});

class FakeXhr extends EventTarget {
  static last: FakeXhr;
  upload = new EventTarget();
  status = 0;
  responseText = "";
  open = vi.fn();
  setRequestHeader = vi.fn();
  send = vi.fn();
  abort = vi.fn();
  constructor() {
    super();
    FakeXhr.last = this;
  }
  progress(loaded: number, total: number) {
    this.upload.dispatchEvent(
      Object.assign(new Event("progress"), { lengthComputable: true, loaded, total }),
    );
  }
  finish(status: number, body: object) {
    this.status = status;
    this.responseText = JSON.stringify(body);
    this.dispatchEvent(new Event("load"));
  }
}
describe("Photo uploads", () => {
  const file = new File(["x"], "a.png", { type: "image/png" });
  function start(signal = new AbortController().signal) {
    vi.stubGlobal("XMLHttpRequest", FakeXhr);
    const onProgress = vi.fn();
    return { onProgress, pending: uploadPhoto(file, signal, onProgress) };
  }
  afterEach(() => {
    vi.useRealTimers();
  });

  it("reports progress and keeps the stored file reference", async () => {
    const { onProgress, pending } = start();
    FakeXhr.last.progress(1, 4);
    FakeXhr.last.finish(200, {
      data: {
        item: {
          id: "a",
          url: "/_emdash/api/media/file/a.png",
          storageKey: "a.png",
          filename: "a.png",
          mimeType: "image/png",
        },
      },
    });
    const slide = await pending;
    expect(onProgress).toHaveBeenCalledWith(0.25);
    expect(slide.image).toMatchObject({
      src: "/_emdash/api/media/file/a.png",
      meta: { storageKey: "a.png" },
    });
  });
  it("lets a slow upload finish but stops one that has stalled", async () => {
    vi.useFakeTimers();
    const { pending } = start();
    const result = pending.catch(failure);
    vi.advanceTimersByTime(50_000);
    FakeXhr.last.progress(1, 4);
    vi.advanceTimersByTime(50_000);
    expect(FakeXhr.last.abort).not.toHaveBeenCalled();
    vi.advanceTimersByTime(10_000);
    expect(FakeXhr.last.abort).toHaveBeenCalledTimes(1);
    expect(await result).toContain("demasiado");
  });
  it("tells cancellation, a refused connection and an expired session apart", async () => {
    const caller = new AbortController();
    const cancelled = start(caller.signal).pending.catch(failure);
    caller.abort();
    expect(FakeXhr.last.abort).toHaveBeenCalledTimes(1);
    expect(await cancelled).toContain("cancelado");

    const refused = start().pending.catch(failure);
    FakeXhr.last.dispatchEvent(new Event("error"));
    expect(await refused).toContain("ligação");

    const expired = start().pending.catch(failure);
    FakeXhr.last.finish(401, { error: { code: "UNAUTHORIZED" } });
    expect(await expired).toContain("sessão");
  });
  it("settles on responses the browser or parser cannot read", async () => {
    const strange = start().pending.catch(failure);
    FakeXhr.last.finish(600, {});
    expect(await strange).toBeTruthy();

    const signedOut = start().pending.catch(failure);
    FakeXhr.last.status = 401;
    FakeXhr.last.responseText = "<html>";
    FakeXhr.last.dispatchEvent(new Event("load"));
    expect(await signedOut).toContain("sessão");
  });
  it("refuses files the site cannot use before sending them", () => {
    expect(fileProblem(file)).toBe("");
    expect(fileProblem(new File(["x"], "a.heic", { type: "image/heic" }))).toContain("JPEG");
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
