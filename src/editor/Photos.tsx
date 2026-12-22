import { useEffect, useEffectEvent, useState } from "react";

import type { Locale } from "../i18n/ui";
import { uploadPhoto, failure } from "./api";
import type { Descriptions } from "./descriptions";
import { describePhoto, fillDescription, withEnglish } from "./descriptions";
import type { Slide, Photo, ProjectFields } from "./model";
import { cover } from "./model";

interface Props {
  images: Array<Slide>;
  onChange: (images: Array<Slide>) => void;
  onBusy: (value: boolean) => void;
  onGenerating: (active: boolean) => void;
  locale?: Locale;
  project?: ProjectFields;
  onProject?: (data: ProjectFields) => void;
}
export function move<T>(rows: Array<T>, index: number, to: number) {
  const next = rows.slice();
  const [row] = next.splice(index, 1);
  next.splice(to, 0, row);
  return next;
}

export default function Photos({
  images,
  onChange,
  onBusy,
  onGenerating,
  project,
  onProject,
  locale,
}: Props) {
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const [queue, setQueue] = useState<Array<string>>([]);
  const missing = [...images.map(cover), project?.banner, project?.preview].flatMap((photo) =>
    photo && !photo.alt.trim() ? [photo.src] : [],
  );
  const current = queue.find((src) => missing.includes(src));
  const generating = !!current;
  useEffect(() => {
    onGenerating(generating);
    return () => onGenerating(false);
  }, [generating, onGenerating]);

  const apply = useEffectEvent((src: string, result: Descriptions) => {
    const next = images.map((slide) => {
      const photo = cover(slide);
      const image = fillDescription(photo, src, result, locale);
      return image === photo ? slide : { ...slide, image, alt: image.alt };
    });
    if (project && onProject) {
      onProject({
        ...project,
        images: next,
        banner: project.banner && fillDescription(project.banner, src, result),
        preview: project.preview && fillDescription(project.preview, src, result),
      });
    } else {
      onChange(next);
    }
  });
  // Process one image at a time without locking the rest of the form.
  useEffect(() => {
    if (!current) {
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    async function generate(src: string) {
      try {
        const result = await describePhoto(src, signal);
        if (!signal.aborted) {
          apply(src, result);
        }
      } catch {
        // Keep the uploaded file and offer one retry for all remaining blanks.
      } finally {
        if (!signal.aborted) {
          setQueue((rows) => rows.filter((row) => row !== src));
        }
      }
    }
    void generate(current);
    return () => controller.abort();
  }, [current]);

  async function add(files: Array<File>, slot?: "banner" | "preview") {
    if (!files.length) {
      return;
    }
    setError("");
    onBusy(true);
    const added: Array<Slide> = [];
    try {
      // Keep selection order and bound memory for full-resolution phone images.
      for (const file of files) {
        setProgress("A enviar " + (added.length + 1) + " de " + files.length + "…");
        const slide = await uploadPhoto(file);
        added.push(slide);
      }
    } catch (error_) {
      setError(failure(error_));
    } finally {
      if (added.length) {
        setQueue(added.flatMap((slide) => (slide.alt.trim() ? [] : [slide.image.src])));
        if (slot && project && onProject) {
          onProject({ ...project, [slot]: cover(added[0]) });
        } else {
          onChange([...images, ...added]);
        }
      }
      setProgress("");
      onBusy(false);
    }
  }
  function picker(label: string, slot?: "banner" | "preview") {
    return (
      <label className="upload">
        {label}
        <input
          type="file"
          disabled={!!current}
          accept="image/jpeg,image/png,image/webp,image/avif"
          multiple={!slot}
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = "";
            void add(files, slot);
          }}
        />
      </label>
    );
  }
  function description(photo: Photo, label: string, update: (next: Photo) => void) {
    return (
      <>
        <label>
          {label}
          <input
            lang={locale === "en" ? "en" : "pt-PT"}
            value={photo.alt}
            placeholder={
              queue.includes(photo.src) ? "A gerar descrição…" : "Escreva uma descrição…"
            }
            onChange={(e) => {
              // A separate crop can still be waiting for this same file.
              if (!photo.alt.trim() && missing.filter((path) => path === photo.src).length === 1) {
                setQueue((rows) => rows.filter((src) => src !== photo.src));
              }
              update({ ...photo, alt: e.target.value });
            }}
          />
        </label>
        {project && (photo.alt.trim() || photo.meta?.altEn !== undefined) && (
          <details className="translation">
            <summary>Descrição em inglês</summary>
            <input
              lang="en"
              aria-label={label + " em inglês"}
              value={photo.meta?.altEn ?? ""}
              placeholder="Usar a mesma descrição…"
              onChange={(e) => update(withEnglish(photo, e.target.value))}
            />
          </details>
        )}
      </>
    );
  }
  function crop(slot: "banner" | "preview", title: string) {
    if (!project || !onProject) {
      return null;
    }
    const custom: Photo | undefined = project[slot] ?? undefined;
    const photo = custom ?? images[0]?.image;
    const selected = images.findIndex((s) => s.image.src === custom?.src);
    return (
      <div className="crop">
        {photo && <img className={slot} src={photo.src} alt="" />}
        <div>
          <label>
            {title}
            <select
              value={custom ? String(selected) : "auto"}
              onChange={(e) => {
                const value = e.target.value;
                onProject({
                  ...project,
                  [slot]: value === "auto" ? undefined : cover(images[Number(value)]),
                });
              }}
            >
              <option value="auto">Usar a capa</option>
              {custom && selected === -1 && (
                <option value="-1" disabled>
                  Fotografia personalizada
                </option>
              )}
              {images.map((slide, i) => (
                <option key={slide.image.src + "-" + i} value={i}>
                  Fotografia {i + 1}
                </option>
              ))}
            </select>
          </label>
          {custom &&
            description(custom, "Descrição da imagem", (image) =>
              onProject({ ...project, [slot]: image }),
            )}
          {picker("Escolher outro ficheiro", slot)}
        </div>
      </div>
    );
  }
  return (
    <section>
      <h2>Fotografias</h2>
      <p>
        {project
          ? "A primeira fotografia serve de capa. O site adapta os recortes à lista e ao final da página."
          : "As fotografias aparecem entre o primeiro e o segundo parágrafo."}
      </p>
      <p>
        As novas fotografias recebem uma descrição automática. Pode corrigi-la antes de publicar.
      </p>
      <div className="gallery">
        {images.map((slide, i) => (
          <div className="slide" key={slide.image.src + "-" + i}>
            <div className="thumb">
              <img src={slide.image.src} alt={slide.alt} />
              <span>{project && i === 0 ? "Capa" : i + 1}</span>
            </div>
            <div className="photo-info">
              {description(cover(slide), "Descrição da fotografia " + (i + 1), (image) =>
                onChange(images.with(i, { ...slide, image, alt: image.alt })),
              )}
              <div className="tools">
                <button
                  type="button"
                  disabled={!i}
                  aria-label={"Mover fotografia " + (i + 1) + " para cima"}
                  onClick={() => onChange(move(images, i, i - 1))}
                >
                  ↑
                </button>
                <button
                  type="button"
                  disabled={i === images.length - 1}
                  aria-label={"Mover fotografia " + (i + 1) + " para baixo"}
                  onClick={() => onChange(move(images, i, i + 1))}
                >
                  ↓
                </button>
                {project && i > 0 && (
                  <button type="button" onClick={() => onChange(move(images, i, 0))}>
                    Usar como capa
                  </button>
                )}
                <button
                  type="button"
                  className="remove"
                  onClick={() => onChange(images.filter((_, idx) => idx !== i))}
                >
                  Retirar
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
      {picker("+ Adicionar fotografias")}
      <span role="status">{progress || (current ? "A gerar descrições…" : "")}</span>
      {!current && missing.length > 0 && (
        <div className="tools" role="status">
          <span>Faltam descrições. Pode escrevê-las ou gerá-las aqui.</span>
          <button type="button" onClick={() => setQueue(missing)}>
            Gerar descrições em falta
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {project && images.length > 0 && (
        <details open={!!project.banner || !!project.preview}>
          <summary>Personalizar os recortes</summary>
          <div className="crops">
            {crop("preview", "Na lista de projetos")}
            {crop("banner", "No final da página")}
          </div>
        </details>
      )}
    </section>
  );
}
