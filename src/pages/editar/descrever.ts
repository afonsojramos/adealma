import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";

import { describeUpload } from "../../describe-upload";

export const POST: APIRoute = ({ request, locals }) =>
  describeUpload(request, locals.user?.role, env);
