import type { Locale } from "../i18n/ui";
import type { PageFields, Photo, Problems, SiteFields, Slide } from "./model";
import { cover, editableValues } from "./model";

/** EmDash keeps one entry per language. The editor shows both as one form. */
export type Both<T> = Record<Locale, T>;
export const LOCALES = ["pt", "en"] as const;

export interface PageTexts {
  title: Both<string>;
  paragraphs: Array<Both<string>>;
  /** Shared, with the English description in `meta.altEn` as on projects. */
  images: Array<Slide>;
}
export const SITE_TEXTS = ["site_name", "site_slogan", "description"] as const;
export type SiteTexts = Record<(typeof SITE_TEXTS)[number], Both<string>>;

function withAlt(photo: Photo, alt: string, altEn: string | undefined): Slide {
  return { image: { ...photo, alt, meta: { ...photo.meta, altEn } }, alt };
}
/** A title that only stands in for a description must be asked for again. */
const describedAs = (photo: Photo | undefined) =>
  photo && !photo.meta?.altFallback ? photo.alt : "";

export function joinPage({ pt, en }: Both<PageFields>): PageTexts {
  const english = en.images.map(cover);
  const portuguese = pt.images.map(cover);
  const only = english.filter(({ src }) => !portuguese.some((photo) => photo.src === src));
  return {
    title: { pt: pt.title, en: en.title },
    paragraphs: Array.from(
      { length: Math.max(pt.paragraphs.length, en.paragraphs.length) },
      (_, i) => ({ pt: pt.paragraphs.at(i)?.text ?? "", en: en.paragraphs.at(i)?.text ?? "" }),
    ),
    images: [
      ...portuguese.map((photo) =>
        withAlt(photo, photo.alt, describedAs(english.find(({ src }) => src === photo.src))),
      ),
      // Keep a photo that only one language has, rather than dropping it unseen.
      ...only.map((photo) => withAlt(photo, "", describedAs(photo))),
    ],
  };
}

export function splitPage(data: PageTexts, original: PageFields, locale: Locale): PageFields {
  return {
    ...original,
    title: data.title[locale],
    paragraphs: data.paragraphs.map((row) => ({ text: row[locale] })),
    images: data.images.map((slide) => {
      const photo = cover(slide);
      const english = photo.meta?.altEn?.trim();
      const standIn = photo.meta?.altFallback ? data.title.en : photo.alt;
      return withAlt(photo, locale === "pt" ? photo.alt : english || standIn, undefined);
    }),
  };
}

export function joinSite({ pt, en }: Both<SiteFields>): SiteTexts {
  return {
    site_name: { pt: pt.site_name, en: en.site_name },
    site_slogan: { pt: pt.site_slogan, en: en.site_slogan },
    description: { pt: pt.description, en: en.description },
  };
}
export function splitSite(data: SiteTexts, original: SiteFields, locale: Locale): SiteFields {
  return {
    ...original,
    site_name: data.site_name[locale],
    site_slogan: data.site_slogan[locale],
    description: data.description[locale],
  };
}

/** Saving a language nobody touched would leave it waiting to be published. */
export function isChanged(kind: "pages" | "site_copy", next: object, saved: object) {
  return JSON.stringify(editableValues(kind, next)) !== JSON.stringify(editableValues(kind, saved));
}

function missing(name: string, text: Both<string>, message: string): Problems {
  return {
    ...(!text.pt.trim() && { [name + "-pt"]: message }),
    ...(!text.en.trim() && { [name + "-en"]: message }),
  };
}
export function pageProblems({ title, paragraphs }: PageTexts): Problems {
  const problems = missing("title", title, "Indique o título.");
  if (!paragraphs.length) {
    problems.paragraphs = "Escreva pelo menos um parágrafo.";
  }
  for (const [i, row] of paragraphs.entries()) {
    const found = missing("paragraph-" + i, row, "Escreva o texto ou retire o parágrafo.");
    Object.assign(problems, found);
  }
  return problems;
}
export function siteProblems(data: SiteTexts): Problems {
  return {
    ...missing("site_name", data.site_name, "Indique o nome do site."),
    ...missing("site_slogan", data.site_slogan, "Indique o slogan."),
    ...missing("description", data.description, "Escreva o texto da página inicial."),
  };
}
