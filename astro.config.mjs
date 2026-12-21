// @ts-check
import cloudflare from "@astrojs/cloudflare";
import react from "@astrojs/react";
import { d1, r2 } from "@emdash-cms/cloudflare";
import { cloudflareEmail } from "@emdash-cms/cloudflare/plugins/cloudflare-email";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "astro/config";
import emdash from "emdash/astro";
import { google } from "emdash/auth/providers/google";

const SITE_URL = "https://adealma.pt";

// https://astro.build/config
export default defineConfig({
  site: SITE_URL,
  // Match the canonical links and the sitemap on routes such as /about.
  trailingSlash: "never",
  // Shortcut to the EmDash admin, which lives under the reserved /_emdash
  // prefix that the integration injects.
  redirects: {
    "/admin": "/_emdash/admin",
  },
  vite: {
    plugins: [tailwindcss()],
  },
  integrations: [
    react(),
    // D1 holds the content, R2 the media.
    emdash({
      siteUrl: SITE_URL,
      authProviders: [google()],
      database: d1({ binding: "DB" }),
      storage: r2({ binding: "MEDIA" }),
      // EmDash uses its hosted plugin registry when the sandbox is enabled.
      sandboxRunner: "@emdash-cms/cloudflare/sandbox",
      // Mail leaves through the EMAIL binding, from the mail.adealma.pt
      // sending domain. Replies go to the studio rather than the no-reply
      // address. Activate under Admin > Extensions, then pick it under
      // Settings > Email.
      plugins: [
        cloudflareEmail({
          from: { email: "no-reply@mail.adealma.pt", name: "A de Alma" },
          replyTo: "formulaobliqua@gmail.com",
        }),
      ],
    }),
  ],
  output: "server",
  adapter: cloudflare({
    imageService: "compile",
  }),
  i18n: {
    locales: ["en", "pt"],
    defaultLocale: "en",
    routing: {
      prefixDefaultLocale: false,
    },
  },
});
