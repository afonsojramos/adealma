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
