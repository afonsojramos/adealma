import { useEffect, useEffectEvent, useRef, useState } from "react";

import type { Locale } from "../i18n/ui";
import { failure, fileProblem, uploadPhoto } from "./api";
import { describePhoto } from "./descriptions";
import type { Descriptions } from "./descriptions";
import {
  applyDescription,
  editSlide,
  editSlot,
  isDescribing,
  isWanted,
  move,
  movedIndex,
  photoKeys,
  photosIn,
  relocated,
  requeued,
  slotPhoto,
} from "./gallery";
import type { Change, CropSlot, DescribeJob, PhotoSet, Place, Upload } from "./gallery";
import type { Photo, Slide } from "./model";
import { cover, pinned, sameImage } from "./model";
import PhotoPanel, { Crop } from "./PhotoPanel";

/** Work that saving would leave behind. */
export interface Activity {
  uploading: boolean;
  failed: boolean;
  generating: boolean;
}
export const IDLE: Activity = { uploading: false, failed: false, generating: false };

type Undo =
  | { kind: "slide"; slide: Slide; index: number }
  | { kind: "slot"; slot: CropSlot; photo: Photo | null | undefined };

interface Props {
  data: PhotoSet;
  change: Change<PhotoSet>;
  onActivity: (activity: Activity) => void;
  disabled: boolean;
  /** Only projects have a list photo, a final photo and shared translations. */
  project?: boolean;
  locale?: Locale;
}

const ACCEPT = "image/jpeg,image/png,image/webp,image/avif";
const SLOT_NAMES = { preview: "Lista de projetos", banner: "Final da página" };
const hasFiles = (e: { dataTransfer: DataTransfer | null }) =>
  !!e.dataTransfer?.types.includes("Files");

function FilePicker({
  label,
  slot,
  onFiles,
}: {
  label: string;
  slot?: CropSlot;
  onFiles: (files: Array<File>, slot?: CropSlot) => void;
}) {
  return (
    <label className="upload">
      {label}
      <input
        type="file"
        accept={ACCEPT}
        multiple={!slot}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          onFiles(files, slot);
        }}
      />
    </label>
  );
}

function Chooser({
  slot,
  images,
  current,
  choose,
  onFiles,
  close,
}: {
  slot: CropSlot;
  images: Array<Slide>;
  current: Photo | null | undefined;
  choose: (photo: Photo | undefined) => void;
  onFiles: (files: Array<File>, slot?: CropSlot) => void;
  close: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  // The first option follows the gallery, so a photo chosen for itself never selects it.
  const find = (matches: (slide: Slide) => boolean) =>
    images.findIndex((slide, i) => i > 0 && matches(slide));
  const exact = find((slide) => sameImage(cover(slide), current));
  const chosen = !current
    ? 0
    : exact === -1
      ? find((slide) => slide.image.src === current.src)
      : exact;
  // Closing the native dialog returns focus to the button that opened it.
  const dismiss = () => ref.current?.close();
  const keys = photoKeys(images);
  return (
    <dialog ref={ref} className="chooser" aria-labelledby="chooser-title" onClose={close}>
      <h3 id="chooser-title">Escolher fotografia: {SLOT_NAMES[slot]}</h3>
      <div className={"choices " + slot}>
        {images.map((slide, i) => (
          <button
            type="button"
            key={keys[i]}
            aria-pressed={i === chosen}
            onClick={() => {
              choose(i ? cover(slide) : undefined);
              dismiss();
            }}
          >
            <Crop photo={cover(slide)} slot={slot} />
            {i ? "Fotografia " + (i + 1) : "Sempre a primeira"}
          </button>
        ))}
      </div>
      <div className="tools">
        <FilePicker
          label="+ Enviar outra fotografia"
          slot={slot}
          onFiles={(files) => {
            onFiles(files, slot);
            dismiss();
          }}
        />
        <button type="button" onClick={dismiss}>
          Cancelar
        </button>
      </div>
    </dialog>
  );
}

export default function Photos({ data, change, onActivity, disabled, project, locale }: Props) {
  const { images } = data;
  const [uploads, setUploads] = useState<Array<Upload>>([]);
  const [progress, setProgress] = useState(0);
  const [jobs, setJobs] = useState<Array<DescribeJob>>([]);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [undo, setUndo] = useState<Array<Undo>>([]);
  const [selected, setSelected] = useState(0);
  const [editing, setEditing] = useState<CropSlot | null>(null);
  const [choosing, setChoosing] = useState<CropSlot | null>(null);
  const [dragged, setDragged] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const [dropping, setDropping] = useState(false);
  const gallery = useRef<HTMLUListElement>(null);
  const section = useRef<HTMLElement>(null);
  const undoButton = useRef<HTMLButtonElement>(null);

  const sending = uploads.find((upload) => !upload.error);
  const job = jobs.find((row) => isWanted(data, row));
  const uploading = !!sending;
  const failed = uploads.some((upload) => upload.error);
  const generating = !!job;
  const jobId = job?.id;
  useEffect(() => {
    onActivity({ uploading, failed, generating });
    return () => onActivity(IDLE);
  }, [uploading, failed, generating, onActivity]);

  const finishUpload = useEffectEvent(({ id, slot }: Upload, slide: Slide) => {
    if (slot) {
      setUndo((rows) => [...rows, { kind: "slot", slot, photo: data[slot] }]);
      change({ [slot]: pinned(cover(slide)) });
    } else {
      change((latest) => ({ images: [...latest.images, slide] }));
    }
    setUploads((rows) => rows.filter((row) => row.id !== id));
    setJobs((rows) => [...rows, { id: crypto.randomUUID(), src: slide.image.src }]);
  });
  // Send one file at a time to keep the chosen order and bound memory for
  // full-resolution phone photos. A failed file waits without holding the rest.
  useEffect(() => {
    if (!sending) {
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    async function send(upload: Upload) {
      setProgress(0);
      try {
        const slide = await uploadPhoto(upload.file, signal, setProgress);
        if (!signal.aborted) {
          finishUpload(upload, slide);
        }
      } catch (error_) {
        if (!signal.aborted) {
          setUploads((rows) =>
            rows.map((row) => (row.id === upload.id ? { ...row, error: failure(error_) } : row)),
          );
        }
      }
    }
    void send(sending);
    return () => controller.abort();
  }, [sending]);

  const describe = useEffectEvent((signal: AbortSignal) =>
    job ? describePhoto(job.src, signal) : Promise.reject(new Error("No job")),
  );
  // Look the job up again, since its photo can move while the model is running.
  const finishJob = useEffectEvent((id: string, result?: Descriptions) => {
    const done = jobs.find((row) => row.id === id);
    if (done && result) {
      change((latest) => applyDescription(latest, done, result, locale));
    } else if (done?.replace) {
      // Blank photos keep a prompt of their own below.
      setError("Não foi possível gerar a descrição. A anterior foi mantida.");
    }
    setJobs((rows) => rows.filter((row) => row.id !== id));
  });
  // Describe one image at a time without locking the rest of the form.
  useEffect(() => {
    if (!jobId) {
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    async function generate(id: string) {
      const result = await describe(signal).catch(() => undefined);
      if (!signal.aborted) {
        finishJob(id, result);
      }
    }
    void generate(jobId);
    return () => controller.abort();
  }, [jobId]);

  // A file dropped beside the gallery would otherwise replace the editor.
  useEffect(() => {
    function ignore(e: DragEvent) {
      if (hasFiles(e)) {
        e.preventDefault();
      }
    }
    window.addEventListener("dragover", ignore);
    window.addEventListener("drop", ignore);
    return () => {
      window.removeEventListener("dragover", ignore);
      window.removeEventListener("drop", ignore);
    };
  }, []);

  function add(files: Array<File>, slot?: CropSlot) {
    setError("");
    setUploads((rows) => [
      ...rows,
      ...files.map((file) => {
        const problem = fileProblem(file);
        const row = { id: crypto.randomUUID(), file, slot };
        return problem ? { ...row, error: problem, refused: true } : row;
      }),
    ]);
  }
  function retry(id?: string) {
    setUploads((rows) => requeued(rows, id));
  }
  function reorder(from: number, to: number) {
    change((latest) => ({ images: move(latest.images, from, to) }));
    setSelected((index) => movedIndex(index, from, to));
    setJobs((rows) => relocated(rows, (index) => movedIndex(index, from, to)));
    setNotice("Fotografia na posição " + (to + 1) + " de " + images.length + ".");
  }
  function remove(index: number) {
    setUndo((rows) => [...rows, { kind: "slide", slide: images[index], index }]);
    change((latest) => ({ images: latest.images.toSpliced(index, 1) }));
    setJobs((rows) =>
      relocated(rows, (row) => (row === index ? null : row > index ? row - 1 : row)),
    );
    setSelected(Math.max(0, Math.min(index, images.length - 2)));
    setNotice("");
    // Keep a second press from removing the next photo.
    requestAnimationFrame(() => undoButton.current?.focus());
  }
  function choose(slot: CropSlot, photo: Photo | undefined) {
    setUndo((rows) => [...rows, { kind: "slot", slot, photo: data[slot] }]);
    change({ [slot]: photo && pinned(photo) });
  }
  function restore(last: Undo) {
    setUndo((rows) => rows.slice(0, -1));
    if (last.kind === "slot") {
      change({ [last.slot]: last.photo });
      requestAnimationFrame(() =>
        section.current?.querySelector<HTMLButtonElement>("." + last.slot + " .swap")?.focus(),
      );
      return;
    }
    const index = Math.min(last.index, images.length);
    change((latest) => ({ images: latest.images.toSpliced(index, 0, last.slide) }));
    setJobs((rows) => relocated(rows, (row) => (row >= index ? row + 1 : row)));
    setSelected(index);
    requestAnimationFrame(() =>
      gallery.current?.querySelectorAll<HTMLButtonElement>("button.pick")[index]?.focus(),
    );
  }
  function edit(src: string, apply: (from: PhotoSet) => Partial<PhotoSet>) {
    change(apply);
    // Typing cancels a description on its way, unless another photo of the same
    // file still needs it. Clearing the text later must not bring the job back.
    const next = { ...data, ...apply(data) };
    setJobs((rows) => rows.filter((row) => row.src !== src || isWanted(next, row)));
  }
  function generate(photo: Photo, place: Place) {
    const replacing = photo.alt.trim() || photo.meta?.altEn?.trim();
    if (replacing && !window.confirm("Substituir a descrição atual por uma nova?")) {
      return;
    }
    setError("");
    setJobs((rows) => [
      ...rows,
      {
        id: crypto.randomUUID(),
        src: photo.src,
        replace: { alt: photo.alt, altEn: photo.meta?.altEn, place },
      },
    ]);
  }
  const describing = (place: Place) => isDescribing(data, jobs, place);
  function caption(photo: Photo, place: Place) {
    if (photo.alt.trim()) {
      return photo.alt;
    }
    return describing(place) ? "A gerar descrição…" : <em>Falta a descrição</em>;
  }
  function uploadState(upload: Upload) {
    const share = upload === sending ? Math.round(progress * 100) : 0;
    return (
      <div className="state">
        {upload.error ? (
          <>
            <strong>{upload.refused ? "Ficheiro não aceite" : "O envio falhou"}</strong>
            <span role="alert">{upload.error}</span>
          </>
        ) : (
          <>
            <span>
              {upload !== sending ? "Em espera…" : share < 100 ? "A enviar…" : "A guardar…"}
            </span>
            <progress max={100} value={share} aria-label={"Envio de " + upload.file.name} />
          </>
        )}
        <span className="file">{upload.file.name}</span>
        <div className="tools">
          {upload.error && !upload.refused && (
            <button type="button" onClick={() => retry(upload.id)}>
              Tentar novamente
            </button>
          )}
          <button
            type="button"
            aria-label={(upload.error ? "Ignorar " : "Cancelar ") + upload.file.name}
            onClick={() => setUploads((rows) => rows.filter((row) => row.id !== upload.id))}
          >
            {upload.error ? "Ignorar" : "Cancelar"}
          </button>
        </div>
      </div>
    );
  }

  const keys = photoKeys(images);
  const index = Math.min(selected, images.length - 1);
  const open = images.length ? cover(images[index]) : undefined;
  const missing = photosIn(data).filter(
    ({ photo, place }) => !photo.alt.trim() && !describing(place),
  );
  const retryable = uploads.filter((upload) => upload.error && !upload.refused);
  const last = undo.at(-1);
  const slotUploads = uploads.filter((upload) => upload.slot);
  // Finishing an upload replaces the photo, so its editor waits for the result.
  const edited = slotUploads.some(({ slot }) => slot === editing) ? null : editing;
  const editedPhoto = edited ? slotPhoto(data, edited) : undefined;
  // An automatic slot has no text of its own, so replace the first photo's.
  const own = edited && data[edited] ? edited : 0;
  return (
    <section
      ref={section}
      className={dropping ? "photos dropping" : "photos"}
      onDragOver={(e) => {
        if (hasFiles(e) && !disabled) {
          e.preventDefault();
          setDropping(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(document.elementFromPoint(e.clientX, e.clientY))) {
          setDropping(false);
        }
      }}
      onDrop={(e) => {
        setDropping(false);
        if (hasFiles(e) && !disabled) {
          e.preventDefault();
          add(Array.from(e.dataTransfer.files));
        }
      }}
    >
      <div className="bar">
        <div>
          <h2>Fotografias</h2>
          <p>
            {project ? "" : "Aparecem entre o primeiro e o segundo parágrafo. "}
            Escolha uma para a editar
            <span className="drag-hint"> ou arraste-a para mudar a ordem</span>. As novas recebem
            uma descrição automática.
          </p>
        </div>
        <FilePicker label="+ Adicionar fotografias" onFiles={add} />
      </div>
      <ul className="gallery" ref={gallery}>
        {images.map((slide, i) => (
          <li
            key={keys[i]}
            draggable={!disabled}
            className={[
              i === index ? "on" : "",
              i === dragged ? "dragged" : "",
              dragged !== null && i === over && i !== dragged
                ? i < dragged
                  ? "before"
                  : "after"
                : "",
            ].join(" ")}
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = "move";
              // Firefox starts a drag only once it carries data.
              e.dataTransfer.setData("text/plain", "");
              setDragged(i);
            }}
            onDragOver={(e) => {
              if (dragged !== null) {
                e.preventDefault();
                setOver(i);
              }
            }}
            onDrop={(e) => {
              if (dragged !== null) {
                e.preventDefault();
                if (i !== dragged) {
                  reorder(dragged, i);
                }
              }
            }}
            onDragEnd={() => {
              setDragged(null);
              setOver(null);
            }}
          >
            <button
              type="button"
              className="pick"
              aria-pressed={i === index}
              onClick={() => setSelected(i)}
            >
              <Crop photo={cover(slide)} slot="carousel" />
              <span className="number">{i + 1}</span>
              <span className="caption">{caption(cover(slide), i)}</span>
            </button>
            <span className="grip" aria-hidden="true">
              ⠿
            </span>
          </li>
        ))}
        {uploads
          .filter((upload) => !upload.slot)
          .map((upload) => (
            <li key={upload.id}>{uploadState(upload)}</li>
          ))}
        <li className="drop" aria-hidden="true">
          Largue fotografias aqui
        </li>
      </ul>
      {retryable.length > 1 && (
        <div className="tools">
          <button type="button" onClick={() => retry()}>
            Tentar enviar todas novamente
          </button>
        </div>
      )}
      <span className="notice" role="status">
        {notice}
      </span>
      {open && (
        <PhotoPanel
          key={keys[index]}
          photo={open}
          slot="carousel"
          title={"Fotografia " + (index + 1)}
          locale={locale}
          generating={describing(index)}
          update={(patch) => edit(open.src, (latest) => editSlide(latest, index, patch))}
          onGenerate={() => generate(open, index)}
        >
          <button
            type="button"
            disabled={!index}
            aria-label={"Mover fotografia " + (index + 1) + " para trás"}
            onClick={() => reorder(index, index - 1)}
          >
            ← Mover
          </button>
          <button
            type="button"
            disabled={index === images.length - 1}
            aria-label={"Mover fotografia " + (index + 1) + " para a frente"}
            onClick={() => reorder(index, index + 1)}
          >
            Mover →
          </button>
          <button type="button" className="remove" onClick={() => remove(index)}>
            Retirar
          </button>
        </PhotoPanel>
      )}
      {missing.length > 0 && (
        <div className="tools" role="status">
          <span>Faltam descrições. Pode escrevê-las ou gerá-las aqui.</span>
          <button
            type="button"
            onClick={() =>
              setJobs((rows) => [
                ...rows,
                ...Array.from(new Set(missing.map(({ photo }) => photo.src)), (src) => ({
                  id: crypto.randomUUID(),
                  src,
                })),
              ])
            }
          >
            Gerar descrições em falta
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {project && (images.length > 0 || data.banner || data.preview || slotUploads.length > 0) && (
        <div className="places">
          <h3>Onde aparecem</h3>
          <div className="slots">
            {(["preview", "banner"] as const).map((slot) => {
              const sent = slotUploads.find((upload) => upload.slot === slot);
              const photo = slotPhoto(data, slot);
              const expanded = !!photo && edited === slot;
              return (
                <div key={slot} className={slot}>
                  {sent ? (
                    uploadState(sent)
                  ) : photo ? (
                    <Crop photo={photo} slot={slot} />
                  ) : (
                    <div className="state">Sem fotografia</div>
                  )}
                  <strong>{SLOT_NAMES[slot]}</strong>
                  <span className="caption">
                    {data[slot] ? caption(data[slot], slot) : "Segue a primeira fotografia"}
                  </span>
                  <div className="tools">
                    <button
                      type="button"
                      className="swap"
                      disabled={!!sent}
                      aria-label={"Trocar a fotografia: " + SLOT_NAMES[slot]}
                      onClick={() => setChoosing(slot)}
                    >
                      Trocar
                    </button>
                    <button
                      type="button"
                      disabled={!!sent || !photo}
                      aria-expanded={expanded}
                      aria-label={"Editar a fotografia: " + SLOT_NAMES[slot]}
                      onClick={() => setEditing(expanded ? null : slot)}
                    >
                      {expanded ? "Fechar" : "Editar"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
          {edited && editedPhoto && (
            <PhotoPanel
              key={edited}
              photo={editedPhoto}
              slot={edited}
              title={SLOT_NAMES[edited]}
              generating={describing(own)}
              update={(patch) => edit(editedPhoto.src, (latest) => editSlot(latest, edited, patch))}
              onGenerate={() => generate(editedPhoto, own)}
            />
          )}
        </div>
      )}
      {last && (
        <div className="undo" role="status">
          <span>{last.kind === "slide" ? "Fotografia retirada" : "Fotografia trocada"}</span>
          <button type="button" ref={undoButton} onClick={() => restore(last)}>
            Anular
          </button>
        </div>
      )}
      {choosing && (
        <Chooser
          slot={choosing}
          images={images}
          current={data[choosing]}
          choose={(photo) => choose(choosing, photo)}
          onFiles={add}
          close={() => setChoosing(null)}
        />
      )}
    </section>
  );
}
