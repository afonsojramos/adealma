import { expect, it } from "vite-plus/test";

import { addressOf, isList, placeAt, sameForm } from "./places";
import type { Place } from "./places";

const places: Array<Place> = [
  { view: "projects" },
  { view: "pages" },
  { view: "new" },
  { view: "project", id: "casas-da-matriz" },
  { view: "project", id: "casas-da-matriz", preview: true },
  { view: "draft", id: "0b6c & =?" },
  { view: "page", id: "about" },
  { view: "page", id: "about", preview: true },
];

it("gives every place an address that leads back to it", () => {
  for (const place of places) {
    expect(placeAt(new URL(addressOf(place), "https://adealma.pt").search)).toEqual(place);
  }
  expect(new Set(places.map(addressOf)).size).toBe(places.length);
  expect(addressOf({ view: "projects" })).toBe("/editar");
});

it("falls back to the projects for an address it does not know", () => {
  expect(placeAt("?ver=outra&x=1")).toEqual({ view: "projects" });
  expect(placeAt("?projeto=")).toEqual({ view: "projects" });
  // Addresses from when each language had its own.
  expect(placeAt("?pagina=about&idioma=en")).toEqual({ view: "page", id: "about" });
});

it("treats a preview as the same form, but not another project or page", () => {
  const [project, preview] = [places[3], places[4]];
  expect(sameForm(project, preview)).toBe(true);
  expect(sameForm(project, { view: "project", id: "casa-do-pescador" })).toBe(false);
  expect(sameForm(places[6], { view: "page", id: "projects" })).toBe(false);
  expect(places.filter(isList)).toEqual([{ view: "projects" }, { view: "pages" }]);
});
