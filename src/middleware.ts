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

const dashboard = "/_emdash/admin";
const returnToEditor = "adealma-editor-return";

export function onRequest(
  {
    routePattern,
    url,
    locals,
    cookies,
  }: Pick<APIContext, "routePattern"> & {
    url?: URL;
    cookies?: Pick<APIContext["cookies"], "set" | "has" | "delete">;
    locals?: { user?: { role: number } | null };
  },
  next: MiddlewareNext,
) {
  // EmDash's Google callback and email confirmation can both land on the
  // dashboard regardless of the login URL. Remember only the editor choice.
  const path = url?.pathname;
  const role = locals?.user?.role;
  if (cookies && url && path === dashboard + "/login" && !role) {
    if (url.searchParams.get("redirect") === "/editar") {
      cookies.set(returnToEditor, "1", {
        path: dashboard,
        httpOnly: true,
        secure: url.protocol === "https:",
        sameSite: "lax",
        maxAge: 900,
      });
    } else if (!url.searchParams.has("error") && cookies.has(returnToEditor)) {
      cookies.delete(returnToEditor, { path: dashboard });
    }
  }
  if (role && (path === dashboard || path === dashboard + "/")) {
    const requested = cookies?.has(returnToEditor);
    if (cookies && requested) {
      cookies.delete(returnToEditor, { path: dashboard });
    }
    if (role === 40 || (role >= 50 && requested)) {
      return new Response(null, {
        status: 302,
        headers: { Location: "/editar", "Cache-Control": "private, no-store" },
      });
    }
  }
  if (disabledRoutes.has(routePattern)) {
    return Response.json(
      { error: { code: "PASSKEY_DISABLED", message: "Use Google or an email link to sign in." } },
      { status: 403 },
    );
  }
  return next();
}
