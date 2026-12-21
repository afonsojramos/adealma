import { expect, it } from "vite-plus/test";

import { publicGallery, projectMedia } from "./public-media";

it("isolates unsupported images without throwing away a page or project", () => {
  const image = { src: "/_emdash/api/media/file/casa.webp", alt: "Casa" };
  const external = { src: "https://example.com/image.jpg" };
  const images = [{ image: external }, null, { image, alt: "Fachada" }];
  expect(publicGallery(images)).toEqual([{ image, alt: "Fachada" }]);
  const result = projectMedia({ images, banner: external, preview: null });
  expect(result.banner).toEqual(image);
  expect(result.preview).toEqual(image);
  expect(projectMedia({ images: null, banner: null, preview: null }).banner.src).toBe(
    "/images/og.png",
  );
});
