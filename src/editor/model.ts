import { z } from "astro/zod";

export const collections = ["projects", "pages", "site_copy"] as const;
export type Collection = (typeof collections)[number];
export const states = { ongoing: "Em curso", on_sale: "Para venda", sold: "Vendido" };

export const mediaPath = z.string().regex(/^\/_emdash\/api\/media\/file\/[\w-]+(?:\.[\w-]+)*$/);
const axis = z.number().min(0).max(1);
// EmDash 1.8 strips local src on save. Older seeded files use id.extension
// without a media row. New uploads retain their exact key under meta.
export const media = z
  .looseObject({
    src: mediaPath.optional(),
    id: z
      .string()
      .regex(/^[\w-]+$/)
      .optional(),
    filename: z.string().optional(),
    // Project galleries and both crops share one entry across locales.
    meta: z
      .looseObject({
        storageKey: z.string().optional(),
        altEn: z.string().optional(),
        // The project name stands in when no description could be generated.
        altFallback: z.boolean().optional().catch(undefined),
        // This reaches an image URL. Unreadable framing falls back to automatic.
        focus: z.object({ x: axis, y: axis }).optional().catch(undefined),
      })
      .nullish(),
    alt: z
      .string()
      .nullish()
      .transform((v) => v ?? ""),
  })
  .transform((value, ctx) => {
    const ext = value.filename?.match(/\.(?:jpe?g|png|webp|avif)$/i)?.[0];
    const key = value.meta?.storageKey ?? (value.id && ext ? value.id + ext : "");
    const src = value.src ?? "/_emdash/api/media/file/" + key;
    if (!mediaPath.safeParse(src).success) {
      ctx.addIssue({ code: "custom", message: "Referência de fotografia inválida." });
      return z.NEVER;
    }
    return { ...value, src };
  });
export type Photo = z.infer<typeof media>;
const photo = z.looseObject({
  image: media,
  alt: z
    .string()
    .nullish()
    .transform((v) => v ?? ""),
});
export type Slide = z.infer<typeof photo>;
const gallery = z
  .array(photo)
  .nullish()
  .transform((v) => v ?? []);
const text = z
  .string()
  .nullish()
  .transform((v) => v ?? "");

// EmDash can return partial drafts. Keep unknown fields on existing entries.
export const projectFields = z.looseObject({
  title: text,
  location: text,
  sale_status: z.enum(["ongoing", "on_sale", "sold"]).default("ongoing"),
  date: text,
  end_date: text,
  images: gallery,
  banner: media.nullish(),
  preview: media.nullish(),
  description_pt: text,
  description_en: text,
});
export const pageFields = z.looseObject({
  title: text,
  paragraphs: z
    .array(z.object({ text }))
    .nullish()
    .transform((v) => v ?? []),
  images: gallery,
});
export const siteFields = z.looseObject({ site_name: text, site_slogan: text, description: text });
export type ProjectFields = z.infer<typeof projectFields>;
export type PageFields = z.infer<typeof pageFields>;
export type SiteFields = z.infer<typeof siteFields>;

export const itemSchema = z.object({
  id: z.string().min(1),
  slug: z.string().nullable(),
  locale: z.enum(["en", "pt"]),
  status: z.string(),
  draftRevisionId: z.string().nullish(),
  liveData: z.record(z.string(), z.unknown()).nullish(),
  data: z.record(z.string(), z.unknown()),
});
export type Item = z.infer<typeof itemSchema>;
// A failed revision lookup can return HTTP 200 with the published fields.
// EmDash adds liveData only when it has actually overlaid the pending draft.
export const savedSchema = z
  .object({ item: itemSchema, _rev: z.string().min(1) })
  .refine(({ item }) => !item.draftRevisionId || !!item.liveData);
export type Saved = z.infer<typeof savedSchema>;

export function projectSlug(title: string, items: Array<Item>) {
  const base =
    title
      .normalize("NFD")
      .replaceAll(/\p{M}/gu, "")
      .toLowerCase()
      .replaceAll(/[^a-z0-9]+/g, "-")
      .slice(0, 100)
      .replaceAll(/^-|-$/g, "") || "projeto";
  const used = new Set(items.map((item) => item.slug));
  let slug = base;
  for (let n = 2; used.has(slug); n++) {
    slug = base + "-" + n;
  }
  return slug;
}

export function cover(slide: Slide) {
  return { ...slide.image, alt: slide.alt.trim() ? slide.alt : slide.image.alt };
}

export type Problems = Partial<Record<string, string>>;
/** What still has to be filled in, by field. Descriptions of photos are never asked for. */
export function projectProblems(data: ProjectFields): Problems {
  const problems: Problems = {};
  if (!data.title.trim()) {
    problems.title = "Indique o nome do projeto.";
  }
  if (!data.location.trim()) {
    problems.location = "Indique a localização.";
  }
  if (!/^\d{4}$/.test(data.date)) {
    problems.date = "Indique o ano com quatro algarismos.";
  }
  if (data.end_date && !/^\d{4}$/.test(data.end_date)) {
    problems.end_date = "Indique o ano com quatro algarismos.";
  } else if (data.end_date && data.end_date < data.date) {
    problems.end_date = "Não pode ser anterior ao ano de início.";
  }
  if (!data.preview) {
    problems.preview = "Adicione a fotografia da lista de projetos.";
  }
  if (!data.banner) {
    problems.banner = "Adicione a fotografia do final da página.";
  }
  if (!data.images.length) {
    problems.images = "Adicione pelo menos uma fotografia à galeria.";
  }
  if (!data.description_pt.trim()) {
    problems.description_pt = "Escreva a descrição em português.";
  }
  if (!data.description_en.trim()) {
    problems.description_en = "Escreva a descrição em inglês.";
  }
  return problems;
}
export function pageProblems(data: PageFields): Problems {
  const problems: Problems = {};
  if (!data.title.trim()) {
    problems.title = "Indique o título.";
  }
  if (!data.paragraphs.length) {
    problems.paragraphs = "Escreva pelo menos um parágrafo.";
  }
  for (const [i, { text: paragraph }] of data.paragraphs.entries()) {
    if (!paragraph.trim()) {
      problems["paragraph-" + i] = "Escreva o texto ou retire o parágrafo.";
    }
  }
  return problems;
}
export function siteProblems(data: SiteFields): Problems {
  return {
    ...(!data.site_name.trim() && { site_name: "Indique o nome do site." }),
    ...(!data.site_slogan.trim() && { site_slogan: "Indique o slogan." }),
    ...(!data.description.trim() && { description: "Escreva o texto da página inicial." }),
  };
}

const pageDefinitions = [
  { slug: "site-copy", kind: "site_copy", title: "Início e identidade" },
  { slug: "projects", kind: "pages", title: "Introdução aos projetos" },
  { slug: "about", kind: "pages", title: "Sobre" },
] as const;

// A page has a stable place in the list even when one translation is missing.
// Never open the other language as a fallback for an edit.
export function groupPages(articles: Array<Item>, site: Array<Item>) {
  return pageDefinitions.map((page) => {
    const items = page.kind === "site_copy" ? site : articles;
    return {
      ...page,
      pt: items.find((item) => item.slug === page.slug && item.locale === "pt"),
      en: items.find((item) => item.slug === page.slug && item.locale === "en"),
    };
  });
}

// Each key names one immutable snapshot. Two tabs can retire their common
// starting point without either deleting the other's newer work.
export function saveLocalDraft(
  storage: Pick<Storage, "setItem" | "removeItem">,
  prefix: string,
  data: ProjectFields,
  previous?: string,
) {
  const key = prefix + crypto.randomUUID();
  storage.setItem(key, JSON.stringify(data));
  if (previous) {
    storage.removeItem(previous);
  }
  return key;
}

function image(value: Photo | null | undefined) {
  const focus = value?.meta?.focus;
  return value ? [value.src, value.alt, value.meta?.altEn, focus?.x, focus?.y] : null;
}
function slides(rows: Array<Slide>) {
  return rows.map((row) => image(cover(row)));
}
// A PUT can return a concurrent writer's revision after rereading the row.
// Compare the editable fields, ignoring provider-generated image metadata.
export function editableValues(kind: Collection, fields: object) {
  if (kind === "projects") {
    const p = projectFields.parse(fields);
    return [
      p.title,
      p.location,
      p.sale_status,
      p.date,
      p.end_date,
      p.description_pt,
      p.description_en,
      slides(p.images),
      image(p.banner),
      image(p.preview),
    ];
  }
  if (kind === "pages") {
    const p = pageFields.parse(fields);
    return [p.title, p.paragraphs.map((row) => row.text), slides(p.images)];
  }
  const p = siteFields.parse(fields);
  return [p.site_name, p.site_slogan, p.description];
}
