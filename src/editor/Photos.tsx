import { useState } from "react";

import { uploadPhoto, failure } from "./api";
import type { Slide, Photo, ProjectFields } from "./model";
import { cover } from "./model";

interface Props {
  images: Array<Slide>;
  onChange: (images: Array<Slide>) => void;
  onBusy: (value: boolean) => void;
  project?: ProjectFields;
  onProject?: (data: ProjectFields) => void;
}
export function move<T>(rows: Array<T>, index: number, to: number) {
  const next = rows.slice();
  const [row] = next.splice(index, 1);
  next.splice(to, 0, row);
  return next;
}

export default function Photos({ images, onChange, onBusy, project, onProject }: Props) {
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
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
          {custom && (
            <label>
              Descrição da imagem
              <input
                value={custom.alt}
                onChange={(e) =>
                  onProject({ ...project, [slot]: { ...custom, alt: e.target.value } })
                }
              />
            </label>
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
      <div className="gallery">
        {images.map((slide, i) => (
          <div className="slide" key={slide.image.src + "-" + i}>
            <div className="thumb">
              <img src={slide.image.src} alt={slide.alt} />
              <span>{project && i === 0 ? "Capa" : i + 1}</span>
            </div>
            <div className="photo-info">
              <label>
                Descrição da fotografia {i + 1}
                <input
                  value={slide.alt}
                  placeholder="Ex. Fachada voltada para o jardim"
                  onChange={(e) => onChange(images.with(i, { ...slide, alt: e.target.value }))}
                />
              </label>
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
      <span role="status">{progress}</span>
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
