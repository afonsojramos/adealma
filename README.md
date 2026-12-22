# A de Alma

Site for [a de alma](https://adealma.pt), built with Astro, EmDash and Tailwind CSS on Cloudflare Workers.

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

## Editor

`/editar` is the Portuguese editor for projects and pages. It uses [shadcn/ui](https://ui.shadcn.com) components on [Base UI](https://base-ui.com), kept in `src/editor/ui`. Its styles live in `src/editor/editor.css` and stay out of the public site's stylesheet.

The browser shrinks each photo to the size its place on the site needs before uploading it. Workers AI writes the alt text in both languages, so the editor never asks for it.
