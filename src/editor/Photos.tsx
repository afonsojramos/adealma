import {
  ArrowLeftIcon,
  ArrowRightIcon,
  CropIcon,
  EllipsisIcon,
  ImagePlusIcon,
  RefreshCwIcon,
  Trash2Icon,
  XIcon,
} from "lucide-react";
import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/editor/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/editor/ui/dropdown-menu";
import { FieldError } from "@/editor/ui/field";
import { Progress } from "@/editor/ui/progress";

import type { Slot } from "../image";
import { Crop, FramingDialog, shape } from "./Crop";
import { move, photoKeys, withFocus } from "./gallery";
import type { Change, MainSlot, PhotoSet, Upload } from "./gallery";
import type { Problems, Slide } from "./model";
import { cover } from "./model";
import { Section } from "./Section";
import { useUploads } from "./useUploads";

/** Uploads that saving or leaving would drop. */
export interface Activity {
  uploading: boolean;
  failed: boolean;
}
export const IDLE: Activity = { uploading: false, failed: false };

interface Props {
  data: PhotoSet;
  change: Change<PhotoSet>;
  onActivity: (activity: Activity) => void;
  disabled: boolean;
  problems?: Problems;
  /** Only projects have photos outside the gallery. */
  project?: boolean;
}

const UNDO = "undo-photo";
const MAIN = {
  preview: {
    title: "Lista de projetos",
    hint: "Vertical. Aparece ao passar o rato sobre o projeto.",
  },
  banner: { title: "Final da página", hint: "Horizontal. Ocupa toda a largura do ecrã." },
};
const hasFiles = (e: { dataTransfer: DataTransfer | null }) =>
  !!e.dataTransfer?.types.includes("Files");

const ACCEPT = "image/jpeg,image/png,image/webp,image/avif,image/heic,image/heif";

function MenuButton({ label }: { label: string }) {
  return (
    <DropdownMenuTrigger
      render={
        <Button
          size="icon-sm"
          variant="outline"
          className="absolute top-2 right-2"
          aria-label={label}
        />
      }
    >
      <EllipsisIcon />
    </DropdownMenuTrigger>
  );
}

/** A place to drop or choose files, in the shape the photo will have. */
function Dropzone({
  slot,
  label,
  name = label,
  multiple = false,
  disabled,
  invalid = false,
  onFiles,
}: {
  slot: Slot;
  label: string;
  /** What a screen reader announces when the visible label relies on its place. */
  name?: string;
  multiple?: boolean;
  disabled: boolean;
  invalid?: boolean;
  onFiles: (files: Array<File>) => void;
}) {
  const [over, setOver] = useState(false);
  return (
    <label
      style={{ aspectRatio: shape(slot) }}
      data-over={over}
      className={
        "relative flex w-full flex-col items-center justify-center gap-2 rounded-md border border-dashed p-3 text-center text-sm transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50 hover:bg-muted data-[over=true]:border-primary data-[over=true]:bg-muted has-disabled:pointer-events-none has-disabled:opacity-50 " +
        (invalid ? "border-destructive" : "border-input")
      }
      onDragOver={(e) => {
        if (hasFiles(e) && !disabled) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false);
        if (hasFiles(e) && !disabled) {
          e.preventDefault();
          onFiles(Array.from(e.dataTransfer.files));
        }
      }}
    >
      <ImagePlusIcon className="size-5" aria-hidden="true" />
      <span>{label}</span>
      <input
        type="file"
        aria-label={name}
        className="absolute inset-0 size-full opacity-0"
        aria-invalid={invalid}
        accept={ACCEPT}
        multiple={multiple}
        disabled={disabled}
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          onFiles(files);
        }}
      />
    </label>
  );
}

function UploadTile({
  upload,
  progress,
  slot,
  retry,
  remove,
}: {
  upload: Upload;
  /** Null while the file waits for its turn. */
  progress: number | null;
  slot: Slot;
  retry: () => void;
  remove: () => void;
}) {
  const { file } = upload;
  const show = useCallback(
    (image: HTMLImageElement | null) => {
      const url = URL.createObjectURL(file);
      if (image) {
        image.src = url;
      }
      return () => URL.revokeObjectURL(url);
    },
    [file],
  );
  const status =
    progress === null
      ? "Em espera…"
      : progress === 0
        ? "A preparar…"
        : progress < 100
          ? "A enviar…"
          : "A guardar…";
  return (
    <div
      style={{ aspectRatio: shape(slot) }}
      className="relative flex w-full flex-col justify-end overflow-hidden rounded-md bg-muted"
    >
      <img
        ref={show}
        alt=""
        className="absolute inset-0 size-full object-cover opacity-40"
        // Not every browser can show every camera format before it is converted.
        onError={(e) => {
          e.currentTarget.hidden = true;
        }}
      />
      <div className="relative flex flex-col gap-2 bg-background/90 p-3 text-sm">
        {upload.error ? (
          <>
            <span role="alert" className="text-destructive">
              {upload.error}
            </span>
            <div className="flex flex-wrap gap-2">
              {!upload.refused && (
                <Button size="sm" onClick={retry}>
                  <RefreshCwIcon /> Tentar novamente
                </Button>
              )}
              <Button
                size="sm"
                variant="outline"
                aria-label={"Ignorar " + upload.file.name}
                onClick={remove}
              >
                Ignorar
              </Button>
            </div>
          </>
        ) : (
          <div className="flex items-center gap-2">
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <span>{status}</span>
              <Progress value={progress ?? 0} aria-label={"Envio de " + upload.file.name} />
            </div>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={"Cancelar " + upload.file.name}
              onClick={remove}
            >
              <XIcon />
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}

export default function Photos({
  data,
  change,
  onActivity,
  disabled,
  problems = {},
  project = false,
}: Props) {
  const { images } = data;
  const files = useRef<Partial<Record<MainSlot, HTMLInputElement | null>>>({});
  // Two uploads can finish together. The second waits for the open dialog.
  const [toFrame, setToFrame] = useState<Array<string>>([]);
  const framing = toFrame.at(0) ?? null;
  const frame = (id: string) => setToFrame((ids) => [...ids.filter((row) => row !== id), id]);
  const [dragged, setDragged] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const { uploads, progress, add, retry, remove } = useUploads(({ slot }, slide) => {
    if (!slot) {
      change((latest) => ({ images: [...latest.images, slide] }));
      return;
    }
    replace(slot, slide);
  });
  const uploading = uploads.some((upload) => !upload.error);
  const failed = uploads.some((upload) => upload.error);
  const report = useEffectEvent(onActivity);
  useEffect(() => {
    report({ uploading, failed });
  }, [uploading, failed]);
  useEffect(() => () => report(IDLE), []);

  // A file dropped beside its target would otherwise replace the editor.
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

  // A notification sits outside this form. Its undo must not change a version
  // that is already being saved, or reach the next form.
  const active = useRef(false);
  useEffect(() => {
    active.current = !disabled;
    return () => {
      active.current = false;
      toast.dismiss(UNDO);
    };
  }, [disabled]);
  function offerUndo(message: string, undo: (latest: PhotoSet) => Partial<PhotoSet>) {
    toast(message, {
      id: UNDO,
      action: {
        label: "Anular",
        onClick: () => {
          if (active.current) {
            change(undo);
          }
        },
      },
    });
  }

  function replace(slot: MainSlot, slide: Slide) {
    const previous = data[slot];
    change({ [slot]: cover(slide) });
    // The shape is fixed, so ask what to keep while the photo is fresh in mind.
    frame(slot);
    if (previous) {
      offerUndo("Fotografia substituída", () => ({ [slot]: previous }));
    }
  }
  function reorder(from: number, to: number) {
    change((latest) => ({ images: move(latest.images, from, to) }));
  }
  function take(index: number) {
    const slide = images[index];
    change((latest) => ({ images: latest.images.toSpliced(index, 1) }));
    offerUndo("Fotografia retirada", (latest) => ({
      images: latest.images.toSpliced(Math.min(index, latest.images.length), 0, slide),
    }));
  }

  const keys = photoKeys(images);
  const tile = (upload: Upload, slot: Slot) => (
    <UploadTile
      upload={upload}
      slot={slot}
      progress={progress(upload)}
      retry={() => retry(upload.id)}
      remove={() => remove(upload.id)}
    />
  );
  const framed = keys.indexOf(framing ?? "");
  const main = framing === "banner" || framing === "preview" ? framing : null;
  const target = main ? data[main] : images[framed] && cover(images[framed]);
  return (
    <>
      {project && (
        <Section
          title="Fotografias principais"
          hint="Cada uma tem uma forma fixa. Depois de a enviar, escolha a parte que aparece."
        >
          <div className="grid max-w-2xl grid-cols-[minmax(0,1fr)_minmax(0,2.72fr)] gap-x-5 max-sm:grid-cols-1 max-sm:gap-y-8">
            {(["preview", "banner"] as const).map((slot) => {
              const upload = uploads.find((row) => row.slot === slot);
              const photo = data[slot];
              const { title, hint } = MAIN[slot];
              return (
                <div
                  key={slot}
                  data-photo={slot}
                  className={"flex flex-col gap-3 " + (slot === "preview" ? "max-sm:max-w-48" : "")}
                >
                  {upload ? (
                    tile(upload, slot)
                  ) : photo ? (
                    <div className="relative">
                      <Crop photo={photo} slot={slot} />
                      <input
                        ref={(input) => {
                          files.current[slot] = input;
                        }}
                        type="file"
                        hidden
                        accept={ACCEPT}
                        onChange={(e) => {
                          const chosen = Array.from(e.target.files ?? []);
                          e.target.value = "";
                          add(chosen, slot);
                        }}
                      />
                      <DropdownMenu>
                        <MenuButton label={"Opções da fotografia: " + title} />
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={() => files.current[slot]?.click()}>
                            <RefreshCwIcon /> Substituir
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => frame(slot)}>
                            <CropIcon /> Enquadrar
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  ) : (
                    <Dropzone
                      slot={slot}
                      label="Adicionar"
                      name={"Adicionar fotografia: " + title}
                      disabled={disabled}
                      invalid={!!problems[slot]}
                      onFiles={(files) => add(files, slot)}
                    />
                  )}
                  <div className="text-sm">
                    <h3>{title}</h3>
                    <p className="text-muted-foreground">{hint}</p>
                  </div>
                  {!photo && !upload && <FieldError>{problems[slot]}</FieldError>}
                </div>
              );
            })}
          </div>
        </Section>
      )}
      <Section
        title={project ? "Galeria" : "Fotografias"}
        hint={
          project
            ? "Aparecem no topo da página do projeto. Arraste para mudar a ordem."
            : "Aparecem entre o primeiro e o segundo parágrafo. Arraste para mudar a ordem."
        }
      >
        <ul className="grid grid-cols-2 gap-4 md:grid-cols-3" aria-label="Fotografias da galeria">
          {images.map((slide, i) => (
            <li
              key={keys[i]}
              draggable={!disabled}
              className={
                "group relative transition-opacity pointer-fine:cursor-grab before:absolute before:inset-y-0 before:w-0.5 before:bg-primary before:opacity-0 " +
                (i === dragged ? "opacity-40 " : "") +
                (dragged !== null && i === over && i !== dragged
                  ? i < dragged
                    ? "before:-left-[9px] before:opacity-100"
                    : "before:-right-[9px] before:opacity-100"
                  : "")
              }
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
              <Crop photo={cover(slide)} slot="carousel" />
              <span className="absolute top-2 left-2 rounded-sm bg-background px-2 text-sm tabular-nums">
                {i + 1}
              </span>
              <DropdownMenu>
                <MenuButton label={"Opções da fotografia " + (i + 1)} />
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => frame(keys[i])}>
                    <CropIcon /> Enquadrar
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={!i} onClick={() => reorder(i, i - 1)}>
                    <ArrowLeftIcon /> Mover para trás
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    disabled={i === images.length - 1}
                    onClick={() => reorder(i, i + 1)}
                  >
                    <ArrowRightIcon /> Mover para a frente
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onClick={() => take(i)}>
                    <Trash2Icon /> Retirar
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          ))}
          {uploads
            .filter((upload) => !upload.slot)
            .map((upload) => (
              <li key={upload.id}>{tile(upload, "carousel")}</li>
            ))}
          <li data-photo="images">
            <Dropzone
              slot="carousel"
              label="Adicionar fotografias"
              multiple
              disabled={disabled}
              invalid={!images.length && !!problems.images}
              onFiles={(files) => add(files)}
            />
          </li>
        </ul>
        {!images.length && <FieldError className="mt-3">{problems.images}</FieldError>}
        {uploads.filter((upload) => upload.error && !upload.refused).length > 1 && (
          <Button variant="outline" className="mt-4" onClick={() => retry()}>
            <RefreshCwIcon /> Tentar enviar todas novamente
          </Button>
        )}
      </Section>
      {framing !== null && target && (
        <FramingDialog
          key={framing + target.src}
          photo={target}
          slot={main ?? "carousel"}
          title={main ? MAIN[main].title : "Fotografia " + (framed + 1)}
          close={() => setToFrame((ids) => ids.slice(1))}
          apply={(focus) =>
            change((latest) => {
              if (main) {
                const photo = latest[main];
                return photo ? { [main]: withFocus(photo, focus) } : {};
              }
              const index = photoKeys(latest.images).indexOf(framing);
              const slide = latest.images[index];
              return slide
                ? {
                    images: latest.images.with(index, {
                      ...slide,
                      image: withFocus(slide.image, focus),
                    }),
                  }
                : {};
            })
          }
        />
      )}
    </>
  );
}
