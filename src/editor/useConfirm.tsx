import { useRef, useState } from "react";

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
  const [asked, setAsked] = useState<Question | null>(null);
  const answer = useRef<((yes: boolean) => void) | null>(null);
  const [open, setOpen] = useState(false);
  function confirm(question: Question) {
    // A new question replaces an open one, which then counts as dismissed.
    answer.current?.(false);
    return new Promise<boolean>((resolve) => {
      answer.current = resolve;
      setAsked(question);
      setOpen(true);
    });
  }
  function reply(yes: boolean) {
    answer.current?.(yes);
    answer.current = null;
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
  /** Withdraw a question about something that is no longer on screen. */
  const dismiss = () => reply(false);
  return { confirm, dismiss, dialog };
}
