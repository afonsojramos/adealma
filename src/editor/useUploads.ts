import { useEffect, useEffectEvent, useState } from "react";

import { failure, uploadPhoto } from "./api";
import { describe } from "./descriptions";
import { requeued } from "./gallery";
import type { MainSlot, Upload } from "./gallery";
import type { Slide } from "./model";
import { prepared, refusal } from "./prepare";

/**
 * Prepare and send one file at a time, to keep the chosen order and bound the
 * memory that full-resolution photos need. A failed file waits without holding
 * up the rest.
 */
export function useUploads(onDone: (upload: Upload, slide: Slide) => void) {
  const [uploads, setUploads] = useState<Array<Upload>>([]);
  const [progress, setProgress] = useState(0);
  const sending = uploads.find((upload) => !upload.error);

  const finish = useEffectEvent((upload: Upload, slide: Slide) => {
    onDone(upload, slide);
    setUploads((rows) => rows.filter((row) => row.id !== upload.id));
    // Saving waits for this if it is still running, and tries again if it failed.
    void describe(slide.image.src).catch(() => null);
  });
  useEffect(() => {
    if (!sending) {
      return;
    }
    const controller = new AbortController();
    const { signal } = controller;
    async function send(upload: Upload) {
      setProgress(0);
      try {
        const file = await prepared(upload.file, upload.slot ?? "carousel");
        signal.throwIfAborted();
        const slide = await uploadPhoto(file, signal, setProgress);
        if (!signal.aborted) {
          finish(upload, slide);
        }
      } catch (error) {
        if (!signal.aborted) {
          const refused = error instanceof Error && error.name === refusal;
          const message = refused ? error.message : failure(error);
          setUploads((rows) =>
            rows.map((row) => (row.id === upload.id ? { ...row, error: message, refused } : row)),
          );
        }
      }
    }
    void send(sending);
    return () => controller.abort();
  }, [sending]);

  return {
    uploads,
    progress: (upload: Upload) => (upload === sending ? Math.round(progress * 100) : null),
    add: (files: Array<File>, slot?: MainSlot) => {
      const added = (slot ? files.slice(0, 1) : files).map((file) => ({
        id: crypto.randomUUID(),
        file,
        slot,
      }));
      // A new file for a main photo takes the place of one that failed.
      setUploads((rows) => [...rows.filter((row) => !slot || row.slot !== slot), ...added]);
    },
    retry: (id?: string) => setUploads((rows) => requeued(rows, id)),
    remove: (id: string) => setUploads((rows) => rows.filter((row) => row.id !== id)),
  };
}
