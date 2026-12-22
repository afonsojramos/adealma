import { useState } from "react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/editor/ui/alert-dialog";

interface Question {
  title: string;
  description?: string;
  action: string;
  destructive?: boolean;
}

/** Ask before losing or publishing work. Resolves to false when dismissed. */
export function useConfirm() {
  const [asked, setAsked] = useState<(Question & { answer: (yes: boolean) => void }) | null>(null);
  const [open, setOpen] = useState(false);
  function confirm(question: Question) {
    // A new question replaces an open one, which then counts as dismissed.
    asked?.answer(false);
    return new Promise<boolean>((resolve) => {
      setAsked({ ...question, answer: resolve });
      setOpen(true);
    });
  }
  function reply(yes: boolean) {
    asked?.answer(yes);
    setOpen(false);
  }
  const dialog = (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) {
          reply(false);
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{asked?.title}</AlertDialogTitle>
          <AlertDialogDescription>{asked?.description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancelar</AlertDialogCancel>
          <AlertDialogAction
            variant={asked?.destructive ? "destructive" : "default"}
            onClick={() => reply(true)}
          >
            {asked?.action}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
  return { confirm, dialog };
}
