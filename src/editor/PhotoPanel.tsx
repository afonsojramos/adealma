import { useState } from "react";

import type { Locale } from "../i18n/ui";
import { SLOTS, objectPosition, slotImage, wholeImage } from "../image";
import type { Slot } from "../image";
import { withEnglish } from "./descriptions";
import { withFocus } from "./gallery";
import type { EditPhoto } from "./gallery";
import type { Photo } from "./model";

const here = () => new URL(window.location.href);
const percent = (value: number) => value * 100 + "%";

/** Very large files can exceed the transform's limits. */
function showOriginal(photo: Photo) {
  return (e: React.SyntheticEvent<HTMLImageElement>) => {
    if (e.currentTarget.getAttribute("src") !== photo.src) {
      e.currentTarget.src = photo.src;
    }
  };
}

/** A photo cropped the way the site shows it in this slot. */
export function Crop({ photo, slot, alt = "" }: { photo: Photo; slot: Slot; alt?: string }) {
  const focus = photo.meta?.focus;
  return (
    <img
      // Position a chosen framing here, so adjusting it never requests new files.
      src={focus ? wholeImage(photo.src, here()) : slotImage(photo.src, slot, here())}
      alt={alt}
      draggable={false}
      style={{
        aspectRatio: SLOTS[slot].width + " / " + SLOTS[slot].height,
        objectPosition: objectPosition(focus),
      }}
      onError={showOriginal(photo)}
    />
  );
}

function Framing({
  photo,
  slot,
  update,
}: {
  photo: Photo;
  slot: Slot;
  update: (edit: EditPhoto) => void;
}) {
  const [ratio, setRatio] = useState(0);
  const [grab, setGrab] = useState<{ pointer: number; at: number; travel: number } | null>(null);
  const focus = photo.meta?.focus;
  if (!focus) {
    return (
      <div className="framing">
        <Crop photo={photo} slot={slot} />
        <p>O site escolhe o enquadramento automaticamente.</p>
        <button
          type="button"
          onClick={() => update((latest) => withFocus(latest, { x: 0.5, y: 0.5 }))}
        >
          Ajustar enquadramento
        </button>
      </div>
    );
  }
  const target = SLOTS[slot].width / SLOTS[slot].height;
  const axis = ratio > target ? "x" : "y";
  const shown = ratio > target ? target / ratio : ratio / target;
  const at = focus[axis];
  const fits = shown > 0.99;
  function set(value: number) {
    const next = Math.round(Math.min(1, Math.max(0, value)) * 100) / 100;
    update((latest) => withFocus(latest, { x: 0.5, y: 0.5, ...latest.meta?.focus, [axis]: next }));
  }
  const start = percent(at * (1 - shown));
  return (
    <div className="framing">
      <div className="whole">
        <img
          src={wholeImage(photo.src, here())}
          alt=""
          draggable={false}
          onError={showOriginal(photo)}
          onLoad={(e) => setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)}
        />
        {ratio > 0 && !fits && (
          <div
            className={"window " + axis}
            style={
              axis === "x"
                ? { left: start, width: percent(shown), top: 0, height: "100%" }
                : { top: start, height: percent(shown), left: 0, width: "100%" }
            }
            onPointerDown={(e) => {
              const box = e.currentTarget.parentElement?.getBoundingClientRect();
              if (!box) {
                return;
              }
              e.currentTarget.setPointerCapture(e.pointerId);
              setGrab({
                at,
                pointer: axis === "x" ? e.clientX : e.clientY,
                travel: (axis === "x" ? box.width : box.height) * (1 - shown),
              });
            }}
            onPointerMove={(e) => {
              if (grab) {
                const pointer = axis === "x" ? e.clientX : e.clientY;
                set(grab.at + (pointer - grab.pointer) / grab.travel);
              }
            }}
            onPointerUp={() => setGrab(null)}
            onPointerCancel={() => setGrab(null)}
          />
        )}
      </div>
      {fits ? (
        <p>Esta fotografia aparece inteira.</p>
      ) : (
        <label>
          Arraste a zona clara ou use o controlo
          <input
            type="range"
            aria-label="Posição do enquadramento"
            min={0}
            max={100}
            value={Math.round(at * 100)}
            onChange={(e) => set(Number(e.target.value) / 100)}
          />
        </label>
      )}
      <button type="button" onClick={() => update((latest) => withFocus(latest, undefined))}>
        Voltar ao automático
      </button>
    </div>
  );
}

interface Props {
  photo: Photo;
  slot: Slot;
  title: string;
  /** Set when each language has its own page, and so a single description. */
  locale?: Locale;
  generating: boolean;
  update: (edit: EditPhoto) => void;
  onGenerate: () => void;
  children?: React.ReactNode;
}

export default function PhotoPanel({
  photo,
  slot,
  title,
  locale,
  generating,
  update,
  onGenerate,
  children,
}: Props) {
  function field(
    label: string,
    lang: string,
    value: string,
    set: (latest: Photo, value: string) => Photo,
  ) {
    return (
      <label>
        {label}
        <textarea
          rows={2}
          lang={lang}
          value={value}
          placeholder={generating ? "A gerar descrição…" : "Escreva uma descrição…"}
          onChange={(e) => {
            const { value: text } = e.target;
            update((latest) => set(latest, text));
          }}
        />
      </label>
    );
  }
  return (
    <div className={"panel " + slot} role="group" aria-label={title}>
      <Framing key={photo.src} photo={photo} slot={slot} update={update} />
      <div className="photo-info">
        <h3>{title}</h3>
        {field(
          locale ? "Descrição" : "Descrição em português",
          locale === "en" ? "en" : "pt-PT",
          photo.alt,
          (latest, alt) => ({ ...latest, alt }),
        )}
        {!locale &&
          field("Descrição em inglês", "en", photo.meta?.altEn ?? "", (latest, altEn) =>
            withEnglish(latest, altEn),
          )}
        <div className="tools">
          <button type="button" disabled={generating} onClick={onGenerate}>
            {generating ? "A gerar…" : photo.alt.trim() ? "Gerar novamente" : "Gerar descrição"}
          </button>
          {children}
        </div>
      </div>
    </div>
  );
}
