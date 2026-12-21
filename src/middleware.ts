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
  {
    routePattern,
    url,
    locals,
  }: Pick<APIContext, "routePattern"> & { url?: URL; locals?: { user?: { role: number } | null } },
  next: MiddlewareNext,
) {
  // Both Google and email sign-in finish at the EmDash dashboard.
  if (
    (url?.pathname === "/_emdash/admin" || url?.pathname === "/_emdash/admin/") &&
    locals?.user?.role === 40
  ) {
    return new Response(null, {
      status: 302,
      headers: { Location: "/editar", "Cache-Control": "private, no-store" },
    });
  }
  if (disabledRoutes.has(routePattern)) {
    return Response.json(
      { error: { code: "PASSKEY_DISABLED", message: "Use Google or an email link to sign in." } },
      { status: 403 },
    );
  }
  return next();
}
