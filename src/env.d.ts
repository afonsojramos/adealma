/// <reference types="astro/client" />
/// <reference types="emdash/locals" />

// Keep the endpoint typed before Wrangler generates local declarations.
declare namespace Cloudflare {
  interface Env {
    MEDIA: R2Bucket;
    IMAGES: ImagesBinding;
    AI: Ai;
  }
}
