import { useState } from "react";

import { Button } from "@/editor/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/editor/ui/dialog";
import { Slider } from "@/editor/ui/slider";

import { SLOTS, objectPosition, slotImage, wholeImage } from "../image";
import type { Focus, Slot } from "../image";
import type { Photo } from "./model";

const here = () => new URL(window.location.href);
const percent = (value: number) => value * 100 + "%";
export const shape = (slot: Slot) => SLOTS[slot].width + " / " + SLOTS[slot].height;

/** Very large files can exceed the transform's limits. */
function showOriginal(photo: Photo) {
  return (e: React.SyntheticEvent<HTMLImageElement>) => {
    if (e.currentTarget.getAttribute("src") !== photo.src) {
      e.currentTarget.src = photo.src;
    }
  };
}

/** A photo cropped the way the site shows it in this slot. */
export function Crop({
  photo,
  slot,
  className = "",
}: {
  photo: Photo;
  slot: Slot;
  className?: string;
}) {
  const focus = photo.meta?.focus;
  return (
    <img
      // Position a chosen framing here, so adjusting it never requests new files.
      src={focus ? wholeImage(photo.src, here()) : slotImage(photo.src, slot, here())}
      alt=""
      draggable={false}
      className={"block w-full rounded-md bg-muted object-cover " + className}
      style={{ aspectRatio: shape(slot), objectPosition: objectPosition(focus) }}
      onError={showOriginal(photo)}
    />
  );
}

/** Choose which part of a photo the site keeps. The file itself is never cut. */
export function FramingDialog({
  photo,
  slot,
  title,
  apply,
  close,
}: {
  photo: Photo;
  slot: Slot;
  title: string;
  apply: (focus: Focus | undefined) => void;
  close: () => void;
}) {
  const [focus, setFocus] = useState<Focus>(photo.meta?.focus ?? { x: 0.5, y: 0.5 });
  const [ratio, setRatio] = useState(0);
  const [grab, setGrab] = useState<{ pointer: number; at: number; travel: number } | null>(null);
  const target = SLOTS[slot].width / SLOTS[slot].height;
  const axis = ratio > target ? "x" : "y";
  const shown = ratio > target ? target / ratio : ratio / target;
  const fits = shown > 0.99;
  const at = focus[axis];
  function set(value: number) {
    const next = Math.round(Math.min(1, Math.max(0, value)) * 100) / 100;
    setFocus((latest) => ({ ...latest, [axis]: next }));
  }
  const start = percent(at * (1 - shown));
  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {ratio > 0 && fits
              ? "Esta fotografia já tem a forma certa e aparece inteira."
              : "Arraste a zona clara para escolher o que aparece no site."}
          </DialogDescription>
        </DialogHeader>
        <div className="relative mx-auto w-fit overflow-hidden rounded-md select-none">
          <img
            src={wholeImage(photo.src, here())}
            alt=""
            draggable={false}
            className="block max-h-[56dvh] max-w-full"
            onError={showOriginal(photo)}
            onLoad={(e) => setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight)}
          />
          {ratio > 0 && !fits && (
            <div
              data-testid="window"
              className={
                "absolute touch-none border-2 border-white shadow-[0_0_0_200vmax_#0009] " +
                (axis === "x" ? "inset-y-0 cursor-ew-resize" : "inset-x-0 cursor-ns-resize")
              }
              style={
                axis === "x"
                  ? { left: start, width: percent(shown) }
                  : { top: start, height: percent(shown) }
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
        {ratio > 0 && !fits && (
          <Slider
            aria-label="Posição do enquadramento"
            className="mx-auto max-w-xs py-2"
            value={[Math.round(at * 100)]}
            onValueChange={(value) => set((typeof value === "number" ? value : value[0]) / 100)}
          />
        )}
        <DialogFooter>
          {photo.meta?.focus && (
            <Button
              variant="ghost"
              className="sm:mr-auto"
              onClick={() => {
                apply(undefined);
                close();
              }}
            >
              Enquadrar automaticamente
            </Button>
          )}
          <Button variant="outline" onClick={close}>
            Cancelar
          </Button>
          <Button
            disabled={!ratio}
            onClick={() => {
              if (!fits) {
                apply(focus);
              }
              close();
            }}
          >
            Confirmar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
