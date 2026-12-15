# A de Alma

Site for [a de alma](https://adealma.com), built with Astro, EmDash and Tailwind CSS on Cloudflare Workers.

![A de Alma](public/images/og.png)

## Development

The project uses [Vite+](https://viteplus.dev) (`vp`) with pnpm.

```sh
vp install      # install dependencies
vp run dev      # start the dev server
vp run check    # format, lint and type-check
vp run build    # type-check the Astro files and build
```

Pushes to `main` deploy through Cloudflare Workers Builds.
