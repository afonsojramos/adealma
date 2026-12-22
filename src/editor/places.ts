import type { Locale } from "../i18n/ui";

/** Everything in the editor that has its own address. */
export type Place = (
  | { view: "projects" | "pages" | "new" }
  /** `id` is a project's address on the site, or the key of a draft on this device. */
  | { view: "project" | "draft"; id: string }
  | { view: "page"; id: string; locale: Locale }
) & { preview?: boolean };

export function placeAt(search: string): Place {
  const params = new URLSearchParams(search);
  const preview = params.has("previa") ? { preview: true } : null;
  const project = params.get("projeto");
  const draft = params.get("rascunho");
  const page = params.get("pagina");
  if (project) {
    return { view: "project", id: project, ...preview };
  }
  if (draft) {
    return { view: "draft", id: draft };
  }
  if (page) {
    const locale = params.get("idioma") === "en" ? "en" : "pt";
    return { view: "page", id: page, locale, ...preview };
  }
  if (params.has("novo")) {
    return { view: "new" };
  }
  return { view: params.get("ver") === "paginas" ? "pages" : "projects" };
}

export function addressOf(place: Place): string {
  const params = new URLSearchParams();
  if (place.view === "pages") {
    params.set("ver", "paginas");
  } else if (place.view === "new") {
    params.set("novo", "1");
  } else if (place.view === "project") {
    params.set("projeto", place.id);
  } else if (place.view === "draft") {
    params.set("rascunho", place.id);
  } else if (place.view === "page") {
    params.set("pagina", place.id);
    if (place.locale === "en") {
      params.set("idioma", "en");
    }
  }
  if (place.preview) {
    params.set("previa", "1");
  }
  const search = params.toString();
  return "/editar" + (search && "?" + search);
}

export function isList({ view }: Place) {
  return view === "projects" || view === "pages";
}
/** Opening or closing a preview stays on the same form. */
export function sameForm(a: Place, b: Place) {
  return addressOf({ ...a, preview: false }) === addressOf({ ...b, preview: false });
}
