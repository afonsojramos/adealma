import { describe, expect, it, vi } from "vite-plus/test";

import { onRequest } from "./middleware";

describe("EmDash sign-in", () => {
  it.each(["options", "verify", "register/options", "register/verify"])(
    "blocks passkey/%s before EmDash handles it",
    async (path) => {
      const next = vi.fn(async () => new Response());
      const response = await onRequest({ routePattern: `/_emdash/api/auth/passkey/${path}` }, next);
      expect(response.status).toBe(403);
      expect(next).not.toHaveBeenCalled();
    },
  );

  it.each([
    "mode",
    "oauth/[provider]",
    "oauth/[provider]/callback",
    "magic-link/send",
    "magic-link/verify",
    "passkey",
    "passkey/[id]",
    "logout",
  ])("leaves %s to EmDash", async (path) => {
    const response = new Response();
    const result = await onRequest(
      { routePattern: `/_emdash/api/auth/${path}` },
      async () => response,
    );
    expect(result).toBe(response);
  });
});

describe("Editor dashboard", () => {
  it.each(["/_emdash/admin", "/_emdash/admin/"])(
    "opens the Portuguese workspace for editors at %s",
    async (path) => {
      const response = await onRequest(
        {
          routePattern: path,
          url: new URL(path, "https://adealma.pt"),
          locals: { user: { role: 40 } },
        },
        async () => new Response(),
      );
      expect(response.status).toBe(302);
      expect(response.headers.get("location")).toBe("/editar");
      expect(response.headers.get("cache-control")).toContain("no-store");
    },
  );
  it.each([
    [50, "/_emdash/admin"],
    [30, "/_emdash/admin"],
    [40, "/_emdash/admin/login"],
    [40, "/_emdash/admin/media"],
  ] as const)("preserves role %i at %s", async (role, path) => {
    const response = await onRequest(
      { routePattern: path, url: new URL(path, "https://adealma.pt"), locals: { user: { role } } },
      async () => new Response(),
    );
    expect(response.status).toBe(200);
  });
});

function browser() {
  const jar = new Set<string>();
  const cookies = {
    set: vi.fn((name: string) => jar.add(name)),
    has: (name: string) => jar.has(name),
    delete: (name: string) => jar.delete(name),
  };
  return {
    visit: (path: string, role?: number) =>
      onRequest(
        {
          routePattern: path,
          url: new URL(path, "https://adealma.pt"),
          cookies,
          locals: { user: role ? { role } : null },
        },
        async () => new Response(),
      ),
    cookies,
  };
}

describe("Sign-in destination", () => {
  it("returns administrators from EmDash sign-in to the editor exactly once", async () => {
    const { visit, cookies } = browser();
    await visit("/_emdash/admin/login?redirect=%2Feditar");
    const landing = await visit("/_emdash/admin", 50);
    expect(landing.headers.get("location")).toBe("/editar");
    expect(cookies.set).toHaveBeenCalledWith(
      expect.any(String),
      "1",
      expect.objectContaining({ httpOnly: true, secure: true, sameSite: "lax", maxAge: 900 }),
    );
    expect((await visit("/_emdash/admin", 50)).status).toBe(200);
  });
  it("clears an abandoned editor sign-in when starting a normal admin login", async () => {
    const { visit } = browser();
    await visit("/_emdash/admin/login?redirect=/editar");
    await visit("/_emdash/admin/login?redirect=%2F_emdash%2Fadmin");
    expect((await visit("/_emdash/admin", 50)).status).toBe(200);
  });
  it("keeps the editor destination after an OAuth retry", async () => {
    const { visit } = browser();
    await visit("/_emdash/admin/login?redirect=/editar");
    await visit("/_emdash/admin/login?error=oauth_denied");
    expect((await visit("/_emdash/admin/", 50)).headers.get("location")).toBe("/editar");
  });
  it("leaves other roles and destinations alone", async () => {
    const { visit } = browser();
    await visit("/_emdash/admin/login?redirect=/editar");
    expect((await visit("/_emdash/admin", 30)).status).toBe(200);
    await visit("/_emdash/admin/login?redirect=/about");
    expect((await visit("/_emdash/admin", 50)).status).toBe(200);
  });
});
