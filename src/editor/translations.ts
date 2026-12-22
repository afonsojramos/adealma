import type { Locale } from "../i18n/ui";
import type { PageFields, Problems, SiteFields, Slide } from "./model";
import { cover, editableValues } from "./model";

/** EmDash keeps one entry per language. The editor shows both as one form. */
export type Both<T> = Record<Locale, T>;
export const LOCALES = ["pt", "en"] as const;

/** A photo in the shared gallery, and what each language stored for it. */
export type SharedSlide = Slide & {
  origin?: Partial<Both<{ slide: Slide; index: number }>> & { place: number };
};
export interface PageTexts {
  title: Both<string>;
  paragraphs: Array<Both<string>>;
  /** The English description is in `meta.altEn`, as on projects. */
  images: Array<SharedSlide>;
  /** The gallery as it was opened. Until it is edited, each language keeps its own. */
  opened: string;
}
export const SITE_TEXTS = ["site_name", "site_slogan", "description"] as const;
export type SiteTexts = Record<(typeof SITE_TEXTS)[number], Both<string>>;

/** A new upload has no place of its own, even when its file was there before. */
const arrangement = (images: Array<SharedSlide>) =>
  JSON.stringify(images.map(({ image, origin }) => [origin?.place, image.src, image.meta?.focus]));
/** A title that only stands in for a description must be asked for again. */
const describedAs = (slide: Slide) => (slide.image.meta?.altFallback ? "" : cover(slide).alt);

export function joinPage({ pt, en }: Both<PageFields>): PageTexts {
  // The same file can appear twice, so pair each use of it only once.
  const unpaired = en.images.map((slide, index) => ({ slide, index }));
  const images = pt.images.map((slide, index): SharedSlide => {
    const match = unpaired.findIndex((other) => other.slide.image.src === slide.image.src);
    const english = match === -1 ? undefined : unpaired.splice(match, 1)[0];
    const meta = { ...slide.image.meta, altEn: english && describedAs(english.slide) };
    return {
      ...slide,
      image: { ...slide.image, meta },
      origin: { place: index, pt: { slide, index }, en: english },
    };
  });
  // Show a photo that only English has, rather than dropping it unseen.
  for (const english of unpaired) {
    const { image } = english.slide;
    const meta = { ...image.meta, altEn: describedAs(english.slide), altFallback: undefined };
    images.push({
      image: { ...image, alt: "", meta },
      alt: "",
      origin: { place: images.length, en: english },
    });
  }
  return {
    title: { pt: pt.title, en: en.title },
    paragraphs: Array.from(
      { length: Math.max(pt.paragraphs.length, en.paragraphs.length) },
      (_, i) => ({ pt: pt.paragraphs.at(i)?.text ?? "", en: en.paragraphs.at(i)?.text ?? "" }),
    ),
    images,
    opened: arrangement(images),
  };
}

/** One shared photo as a single language stores it, with that language's other fields. */
function slideIn(shared: SharedSlide, title: Both<string>, locale: Locale): Slide {
  const { origin, ...slide } = shared;
  const photo = cover(slide);
  const own = origin?.[locale]?.slide;
  const first = (origin?.pt ?? origin?.en)?.slide.image.meta?.focus;
  const reframed = JSON.stringify(first) !== JSON.stringify(photo.meta?.focus);
  const english = photo.meta?.altEn?.trim();
  const alt = locale === "pt" ? photo.alt : english || title.en;
  const base = own ?? slide;
  const meta = {
    ...base.image.meta,
    altEn: undefined,
    altFallback: (locale === "pt" ? photo.meta?.altFallback : !english) || undefined,
    focus: own && !reframed ? own.image.meta?.focus : photo.meta?.focus,
  };
  return { ...base, image: { ...base.image, alt, meta }, alt };
}

export function splitPage(data: PageTexts, original: PageFields, locale: Locale): PageFields {
  const edited = arrangement(data.images) !== data.opened;
  const images = edited
    ? data.images
    : data.images
        .filter(({ origin }) => origin?.[locale])
        .toSorted((a, b) => (a.origin?.[locale]?.index ?? 0) - (b.origin?.[locale]?.index ?? 0));
  return {
    ...original,
    title: data.title[locale],
    paragraphs: data.paragraphs.map((row) => ({ text: row[locale] })),
    images: Array.from(images, (slide) => slideIn(slide, data.title, locale)),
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
