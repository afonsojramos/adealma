import type { APIContext, MiddlewareNext } from "astro";

// EmDash's built-in "passkey" mode also provides Google and email links.
// Match Astro's resolved routes so URL formatting cannot change the policy.
// Leave stored keys alone and keep their list, rename and removal available.
const disabledRoutes = new Set([
  "/_emdash/api/auth/passkey/options",
  "/_emdash/api/auth/passkey/verify",
  "/_emdash/api/auth/passkey/register/options",
  "/_emdash/api/auth/passkey/register/verify",
]);

export function onRequest(
  { routePattern }: Pick<APIContext, "routePattern">,
  next: MiddlewareNext,
) {
  if (disabledRoutes.has(routePattern)) {
    return Response.json(
      { error: { code: "PASSKEY_DISABLED", message: "Use Google or an email link to sign in." } },
      { status: 403 },
    );
  }
  return next();
}
