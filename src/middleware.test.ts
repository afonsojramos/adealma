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
