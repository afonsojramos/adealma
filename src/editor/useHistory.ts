import { z } from "astro/zod";
import { useEffect, useEffectEvent, useRef } from "react";

import { addressOf, isList, placeAt } from "./places";
import type { Place } from "./places";

const stored = z.object({
  /** Position among the editor's own entries, to undo a refused step. */
  at: z.number(),
  /** Whether the entry before this one is the list, or the form behind a preview. */
  returns: z.boolean(),
});
function entry() {
  return stored.safeParse(window.history.state).data ?? { at: 0, returns: false };
}
/** Change the address of what is already on screen. */
function rename(place: Place) {
  window.history.replaceState(entry(), "", addressOf(place));
}

/**
 * Keep the address bar and the browser's history in step with the editor. The
 * browser moves first and tells the page afterwards, so a refused step has to
 * be reversed.
 */
export function useHistory({
  arrive,
  mayLeave,
}: {
  /** Show a place, after any navigation and once on loading. */
  arrive: (place: Place) => void;
  /** Ask before losing work. */
  mayLeave: (next: Place) => boolean | Promise<boolean>;
}) {
  const at = useRef(0);
  const asking = useRef(false);
  const reversing = useRef(false);
  const allowed = useRef(false);

  const moved = useEffectEvent(async () => {
    if (reversing.current) {
      reversing.current = false;
      return;
    }
    // Further presses while the question is open only change where it leads.
    if (asking.current) {
      return;
    }
    asking.current = true;
    const yes = allowed.current || (await mayLeave(placeAt(window.location.search)));
    allowed.current = false;
    asking.current = false;
    const now = entry().at;
    if (yes) {
      at.current = now;
      arrive(placeAt(window.location.search));
    } else if (now !== at.current) {
      reversing.current = true;
      window.history.go(at.current - now);
    }
  });
  const start = useEffectEvent(() => {
    at.current = entry().at;
    window.history.replaceState(entry(), "");
    arrive(placeAt(window.location.search));
  });
  useEffect(() => {
    const onPop = () => void moved();
    start();
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  return {
    rename,
    go(place: Place) {
      const returns = isList(placeAt(window.location.search)) !== isList(place) || !!place.preview;
      at.current += 1;
      allowed.current = false;
      window.history.pushState({ at: at.current, returns }, "", addressOf(place));
      arrive(place);
    },
    /** Swap one place for another without adding a step to go back through. */
    replace(place: Place) {
      rename(place);
      arrive(place);
    },
    /** Leave for the place this was opened from. The caller has already asked. */
    leave(fallback: Place) {
      if (entry().returns) {
        allowed.current = true;
        window.history.back();
      } else {
        rename(fallback);
        arrive(fallback);
      }
    },
  };
}
