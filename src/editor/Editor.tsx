import { ArrowLeftIcon, PencilIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/editor/ui/badge";
import { Button } from "@/editor/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/editor/ui/dialog";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/editor/ui/empty";
import { Toaster } from "@/editor/ui/sonner";
import { Spinner } from "@/editor/ui/spinner";
import { ToggleGroup, ToggleGroupItem } from "@/editor/ui/toggle-group";

import type { Locale } from "../i18n/ui";
import { entries, failure, logout, previewUrl, publish, read, save } from "./api";
import { Crop } from "./Crop";
import { hasPlaceholder, withDescriptions } from "./descriptions";
import { PageForm, ProjectForm, SiteForm } from "./Fields";
import { patched } from "./gallery";
import {
  cover,
  groupPages,
  pageFields,
  projectFields,
  projectProblems,
  projectSlug,
  saveLocalDraft,
  siteFields,
  states,
} from "./model";
import type { Collection, Item, Problems, ProjectFields, Saved } from "./model";
import { IDLE } from "./Photos";
import { isList, sameForm } from "./places";
import type { Place } from "./places";
import {
  LOCALES,
  isChanged,
  joinPage,
  joinSite,
  pageProblems,
  siteProblems,
  splitPage,
  splitSite,
} from "./translations";
import type { Both, PageTexts, SiteTexts } from "./translations";
import { useConfirm } from "./useConfirm";
import { useHistory } from "./useHistory";

const ROW =
  "flex items-center gap-5 rounded-md px-4 py-4 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-50";
/** The highlight reaches past the text, which stays aligned with the page. */
const FULL_ROW = ROW + " -mx-4 w-[calc(100%+2rem)]";

type Form =
  | { kind: "projects"; data: ProjectFields; saved: Saved | null; localKey?: string }
  /** `halfway` means one language of these edits is already public. */
  | { kind: "pages"; data: PageTexts; saved: Both<Saved>; halfway?: boolean }
  | { kind: "site_copy"; data: SiteTexts; saved: Both<Saved>; halfway?: boolean };
/** `session` tells one opening of a form from the next, even of the same project. */
type Editing = Form & { session: number };
type LocalDraft = { key: string; data: ProjectFields };

function localDrafts(prefix: string) {
  const drafts: Array<LocalDraft> = [];
  try {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith(prefix)) {
        continue;
      }
      try {
        const data = projectFields.parse(JSON.parse(localStorage.getItem(key) ?? "null"));
        drafts.push({ key, data });
      } catch {
        /* Ignore unreadable entries without deleting them. */
      }
    }
  } catch {
    /* Cloud editing still works with browser storage disabled. */
  }
  return drafts;
}
function problemsOf({ kind, data }: Form): Problems {
  if (kind === "projects") {
    return projectProblems(data);
  }
  return kind === "pages" ? pageProblems(data) : siteProblems(data);
}
/** The entries behind a form. A new project has none yet. */
function savedIn(form: Form) {
  if (form.kind === "projects") {
    return form.saved ? [form.saved] : [];
  }
  return [form.saved.pt, form.saved.en];
}
function language(locale: Locale) {
  return locale === "pt" ? "Português" : "Inglês";
}
function Status({ item }: { item: Item }) {
  if (item.status !== "published") {
    return <Badge variant="outline">Rascunho</Badge>;
  }
  return item.draftRevisionId ? <Badge variant="outline">Por publicar</Badge> : null;
}
const waits = (item?: Item) => !!item && (item.status !== "published" || !!item.draftRevisionId);
/** Both languages share one row, so say which of them still has changes to publish. */
function PageStatus({ pt, en }: { pt?: Item; en?: Item }) {
  if (!pt || !en) {
    return <Badge variant="outline">Tradução em falta</Badge>;
  }
  if (!waits(pt) && !waits(en)) {
    return null;
  }
  const where = waits(pt) && waits(en) ? "" : waits(pt) ? " em português" : " em inglês";
  return <Badge variant="outline">Por publicar{where}</Badge>;
}
function LanguageToggle({ locale, select }: { locale: Locale; select: (locale: Locale) => void }) {
  return (
    <ToggleGroup
      aria-label="Idioma"
      variant="outline"
      spacing={0}
      value={[locale]}
      onValueChange={(value) => {
        const next = (["pt", "en"] as const).find((option) => option === value[0]);
        if (next) {
          select(next);
        }
      }}
    >
      {(["pt", "en"] as const).map((option) => (
        <ToggleGroupItem key={option} value={option} className="!px-4">
          {language(option)}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
function Preview({
  kind,
  saved,
  close,
}: {
  kind: Collection;
  saved: Both<Saved>;
  close: () => void;
}) {
  const [locale, setLocale] = useState<Locale>("pt");
  return (
    <Dialog open onOpenChange={(open) => !open && close()}>
      <DialogContent
        showCloseButton={false}
        className="flex h-[96dvh] max-w-[96vw] flex-col gap-0 overflow-hidden p-0 sm:max-w-[96vw]"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b p-3">
          <DialogTitle className="sr-only">Pré-visualização</DialogTitle>
          <LanguageToggle locale={locale} select={setLocale} />
          <Button variant="outline" onClick={close}>
            Voltar à edição
          </Button>
        </div>
        <iframe
          // A new frame per language, since moving one adds to the browser's history.
          key={locale}
          title="Pré-visualização do rascunho"
          className="w-full flex-1"
          src={previewUrl(kind, saved[locale], locale)}
        />
      </DialogContent>
    </Dialog>
  );
}
async function load(kind: Collection, item: Item): Promise<Saved> {
  const saved = await read(kind, item);
  if (
    saved.item.locale !== item.locale ||
    saved.item.id !== item.id ||
    (kind !== "projects" && saved.item.slug !== item.slug)
  ) {
    throw new Error("Não foi possível abrir esta versão. Volte à lista e tente novamente.");
  }
  return saved;
}
async function openProject(item: Item): Promise<Form> {
  const saved = await load("projects", item);
  return { kind: "projects", saved, data: projectFields.parse(saved.item.data) };
}
function pageForm(kind: "pages" | "site_copy", saved: Both<Saved>): Form {
  const [pt, en] = [saved.pt.item.data, saved.en.item.data];
  return kind === "pages"
    ? { kind, saved, data: joinPage({ pt: pageFields.parse(pt), en: pageFields.parse(en) }) }
    : { kind, saved, data: joinSite({ pt: siteFields.parse(pt), en: siteFields.parse(en) }) };
}
async function loadPage(kind: "pages" | "site_copy", items: Both<Item>): Promise<Form> {
  const [pt, en] = await Promise.all([load(kind, items.pt), load(kind, items.en)]);
  return pageForm(kind, { pt, en });
}
/** The new revision, only while it still holds what was just published. */
async function reread(kind: "pages" | "site_copy", { item }: Saved): Promise<Saved | null> {
  try {
    const fresh = await load(kind, item);
    const same = !waits(fresh.item) && !isChanged(kind, fresh.item.data, item.data);
    return same ? fresh : null;
  } catch {
    return null;
  }
}
/** One language of a form, as its entry stores it. */
function entryData(form: Exclude<Form, { kind: "projects" }>, locale: Locale) {
  const original = form.saved[locale].item.data;
  return form.kind === "pages"
    ? splitPage(form.data, pageFields.parse(original), locale)
    : splitSite(form.data, siteFields.parse(original), locale);
}
/** Bring the first field that needs attention into view, whichever kind it is. */
function showProblem() {
  requestAnimationFrame(() => {
    const field = document.querySelector<HTMLElement>("main [aria-invalid=true]");
    field?.focus({ preventScroll: true });
    field?.scrollIntoView({ block: "center", behavior: "smooth" });
  });
}

export default function Editor({ admin, userId }: { admin: boolean; userId: string }) {
  const prefix = "adealma:projeto:" + userId + ":";
  const [tab, setTab] = useState<"projects" | "pages">("projects");
  const [projects, setProjects] = useState<Array<Item>>([]);
  const [pages, setPages] = useState<ReturnType<typeof groupPages>>([]);
  const [locals, setLocals] = useState<Array<LocalDraft>>([]);
  const [form, setForm] = useState<Editing | null>(null);
  const [dirty, setDirty] = useState(false);
  const [activity, setActivity] = useState(IDLE);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [attempted, setAttempted] = useState(false);
  const [preview, setPreview] = useState(false);
  const { confirm, dismiss, dialog } = useConfirm();
  const heading = useRef<HTMLHeadingElement>(null);
  const signedOut = useRef(false);
  const sessions = useRef(0);
  /** The latest task. An earlier one that finishes late must not change the screen. */
  const latest = useRef(0);
  /** What is on screen, and whether leaving it now would interrupt a save. */
  const shown = useRef<Place | null>(null);
  const saving = useRef(false);

  async function run(task: (current: () => boolean) => Promise<void>) {
    latest.current += 1;
    const id = latest.current;
    const current = () => id === latest.current;
    setBusy(true);
    setError("");
    try {
      await task(current);
    } catch (error_) {
      if (current()) {
        setError(failure(error_));
      }
    } finally {
      if (current()) {
        setBusy(false);
      }
    }
  }
  /** Run a task that navigation must wait for. */
  function commit(task: () => Promise<void>) {
    saving.current = true;
    void run(task).finally(() => {
      // Signing out leaves the page. Nothing new may open in the meantime.
      saving.current = signedOut.current;
    });
  }
  const refresh = useCallback(
    () =>
      Promise.all([entries("projects"), entries("pages"), entries("site_copy")]).then(
        ([list, articles, site]) => {
          const groups = groupPages(articles, site);
          setLocals(localDrafts(prefix));
          setProjects(list);
          setPages(groups);
          return { list, groups };
        },
      ),
    [prefix],
  );
  // Failed uploads exist only in this form until they are sent again.
  const unsent = activity.uploading || activity.failed;
  useEffect(() => {
    if (!dirty && !busy && !unsent) {
      return;
    }
    function warn(e: BeforeUnloadEvent) {
      if (!signedOut.current) {
        e.preventDefault();
      }
    }
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty, busy, unsent]);
  function show(next: Form | null) {
    sessions.current += 1;
    setForm(next && { ...next, session: sessions.current });
    setPreview(false);
    setDirty(false);
    setAttempted(false);
    setError("");
    window.scrollTo(0, 0);
    requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }));
  }
  // Uploads and descriptions can finish between a keystroke and its render.
  function change(update: (current: Editing) => Editing) {
    setForm((current) => current && update(current));
    setDirty(true);
    setError("");
  }
  /** Find what an address points at, or null when it is no longer there. */
  async function find(place: Place): Promise<Form | null> {
    if (place.view === "new" || place.view === "draft") {
      if (place.view === "draft") {
        const localKey = prefix + place.id;
        const draft = localDrafts(prefix).find(({ key }) => key === localKey);
        return draft ? { kind: "projects", saved: null, localKey, data: draft.data } : null;
      }
      const date = String(new Date().getFullYear());
      return { kind: "projects", saved: null, data: projectFields.parse({ date }) };
    }
    if (!("id" in place)) {
      return null;
    }
    const { view, id: address } = place;
    function search({ list, groups }: Awaited<ReturnType<typeof refresh>>) {
      if (view === "project") {
        const item = list.find(({ id, slug }) => (slug ?? id) === address);
        return item && (() => openProject(item));
      }
      const group = groups.find(({ slug }) => slug === address);
      if (!group?.pt || !group.en) {
        return undefined;
      }
      const { kind, pt, en } = group;
      return () => loadPage(kind, { pt, en });
    }
    // A bookmark arrives before the lists do, and the lists on hand can be older
    // than what was just saved.
    const known = projects.length || pages.length ? { list: projects, groups: pages } : null;
    const open = (known && search(known)) ?? search(await refresh());
    return open ? open() : null;
  }
  function arrive(place: Place) {
    // The old form stays on screen while the next one loads. Its question must not.
    dismiss();
    const before = shown.current;
    shown.current = place;
    if (before && !isList(place) && sameForm(before, place)) {
      setPreview(!!place.preview);
      return;
    }
    setTab(place.view === "pages" || place.view === "page" ? "pages" : "projects");
    if (isList(place)) {
      show(null);
      void run(async () => {
        await refresh();
      });
      return;
    }
    void run(async (current) => {
      try {
        const found = await find(place);
        if (!current()) {
          return;
        }
        if (!found) {
          throw new Error("Este conteúdo já não existe.");
        }
        show(found);
        // The preview may have been opened or closed while this was loading.
        setPreview(!!shown.current?.preview && savedIn(found).length > 0);
      } catch (error_) {
        // Fall back to the list, where there is something to choose from.
        if (current()) {
          const list: Place = { view: place.view === "page" ? "pages" : "projects" };
          shown.current = list;
          history.rename(list);
          show(null);
          await refresh().catch(() => null);
        }
        throw error_;
      }
    });
  }
  function waitForSave() {
    if (saving.current) {
      toast("Aguarde um momento.", { id: "wait" });
    }
    return saving.current;
  }
  function visit(place: Place) {
    if (!waitForSave()) {
      history.go(place);
    }
  }
  const history = useHistory({
    arrive,
    mayLeave: (next) => {
      if (waitForSave()) {
        return false;
      }
      return (
        (!!shown.current && !isList(next) && sameForm(shown.current, next)) ||
        canLeave("Sair sem guardar?", "Sair sem guardar")
      );
    },
  });
  async function canLeave(title: string, action: string) {
    if (!dirty && !unsent) {
      return true;
    }
    const description = activity.uploading
      ? "Há fotografias a ser enviadas e alterações por guardar."
      : "As alterações por guardar vão perder-se.";
    return confirm({ title, description, action, destructive: true });
  }
  async function back() {
    if (await canLeave("Sair sem guardar?", "Sair sem guardar")) {
      history.leave({ view: tab });
    }
  }
  async function discard(key: string) {
    const yes = await confirm({
      title: "Apagar este rascunho?",
      description: "Só existe neste dispositivo e não pode ser recuperado.",
      action: "Apagar",
      destructive: true,
    });
    if (!yes) {
      return;
    }
    try {
      localStorage.removeItem(key);
      setLocals(localDrafts(prefix));
    } catch {
      setError("Não foi possível apagar o rascunho deste dispositivo.");
    }
  }
  async function leave() {
    if (await canLeave("Terminar a sessão sem guardar?", "Terminar sessão")) {
      commit(async () => {
        await logout();
        // The user already confirmed leaving before signing out.
        signedOut.current = true;
        window.location.replace("/pt");
      });
    }
  }
  /** Saving gives new work its own address, so a refresh finds it again. */
  function renamed(place: Place) {
    shown.current = place;
    history.rename(place);
  }
  function saveOnDevice(data: ProjectFields, previous?: string) {
    try {
      const localKey = saveLocalDraft(localStorage, prefix, data, previous);
      setForm((open) => (open?.kind === "projects" ? { ...open, localKey } : open));
      renamed({ view: "draft", id: localKey.slice(prefix.length) });
      setDirty(false);
      toast.success("Rascunho guardado neste dispositivo", {
        description: "Fica guardado no site quando todos os campos estiverem preenchidos.",
      });
    } catch {
      setAttempted(true);
      setError("Não foi possível guardar neste dispositivo. Preencha os campos em falta.");
      showProblem();
    }
  }
  type Project = Extract<Editing, { kind: "projects" }>;
  async function saveProject(current: Project): Promise<Project> {
    const next = { ...current, data: await withDescriptions(current.data, current.data.title) };
    // Only a new project needs an address, and it must differ from the current ones.
    const slug = current.saved ? "" : projectSlug(next.data.title, await entries("projects"));
    const saved = await save("projects", current.saved, next.data, slug);
    const done = { ...next, saved, localKey: undefined };
    setForm(done);
    if (!current.saved) {
      renamed({ view: "project", id: saved.item.slug ?? saved.item.id });
    }
    if (current.localKey) {
      try {
        localStorage.removeItem(current.localKey);
      } catch {
        setError("A cópia deste dispositivo continua guardada.");
      }
    }
    return done;
  }
  type Page = Exclude<Editing, Project>;
  /** Keep each language as soon as it is done, so a retry only repeats the other. */
  async function saveBoth(current: Page): Promise<Page> {
    let next = current;
    if (next.kind === "pages") {
      const { images } = await withDescriptions({ images: next.data.images }, next.data.title.pt);
      next = { ...next, data: { ...next.data, images } };
    }
    const saved = { ...next.saved };
    for (const locale of LOCALES) {
      const data = entryData(next, locale);
      if (isChanged(next.kind, data, saved[locale].item.data)) {
        saved[locale] = await save(next.kind, saved[locale], data, "");
        setForm({ ...next, saved: { ...saved } });
      }
    }
    // Start again from what is stored, so the next edit is compared with that.
    const opened = pageForm(next.kind, saved);
    if (opened.kind === "projects") {
      return next;
    }
    const done = { ...opened, session: next.session };
    setForm(done);
    return done;
  }
  async function publishBoth(current: Page) {
    const saved = { ...current.saved };
    for (const locale of LOCALES) {
      const { item } = saved[locale];
      if (waits(item)) {
        await publish(current.kind, saved[locale]);
        // It is public now, whatever happens next, so a retry must skip it.
        const done = { ...item, status: "published", draftRevisionId: null };
        saved[locale] = { ...saved[locale], item: done };
        setForm({ ...current, saved: { ...saved }, halfway: true });
        // Without its new revision, EmDash refuses a later save instead of
        // letting it overwrite somebody else's work.
        saved[locale] = (await reread(current.kind, saved[locale])) ?? saved[locale];
        setForm({ ...current, saved: { ...saved }, halfway: true });
      }
    }
  }
  async function submit(current: Editing, action: "save" | "preview" | "publish") {
    if (Object.keys(problemsOf(current)).length) {
      if (action === "save" && current.kind === "projects" && !current.saved) {
        saveOnDevice(current.data, current.localKey);
        return;
      }
      setAttempted(true);
      setError("Falta preencher alguns campos.");
      showProblem();
      return;
    }
    if (action === "publish") {
      const yes = await confirm({
        title: "Publicar no site?",
        description:
          (activity.failed ? "Há fotografias que não foram enviadas. " : "") +
          "As alterações ficam visíveis em português e inglês.",
        action: "Publicar",
      });
      if (!yes) {
        return;
      }
    }
    commit(async () => {
      let done = current;
      // A saved draft can still hold a placeholder. Try once more before it is public.
      // A new description now would reopen the language that is already public.
      const retry =
        action === "publish" &&
        current.kind !== "site_copy" &&
        !(current.kind === "pages" && current.halfway) &&
        hasPlaceholder(current.data);
      if (dirty || !savedIn(current).length || retry) {
        done = current.kind === "projects" ? await saveProject(current) : await saveBoth(current);
        setDirty(false);
      }
      if (action === "publish") {
        if (done.kind !== "projects") {
          await publishBoth(done);
        } else if (done.saved) {
          await publish("projects", done.saved);
        }
        toast.success("Publicado");
        saving.current = false;
        history.leave({ view: tab });
      } else if (action === "preview") {
        if (shown.current) {
          history.go({ ...shown.current, preview: true });
        }
      } else {
        toast.success("Rascunho guardado");
      }
    });
  }
  const page =
    form && form.kind !== "projects"
      ? pages.find((p) => p.slug === form.saved.pt.item.slug)
      : undefined;
  const title = form?.kind === "projects" ? form.data.title || "Novo projeto" : page?.title;
  const stored = form ? savedIn(form) : [];
  const pending = dirty || !stored.length || stored.some(({ item }) => waits(item));
  // The browser lists these in its history.
  const tabTitle = (title ?? (tab === "pages" ? "Páginas" : "Projetos")) + " · a de alma";
  useEffect(() => {
    document.title = tabTitle;
  }, [tabTitle]);
  const problems = form && attempted ? problemsOf(form) : {};
  const state = busy
    ? "A aguardar…"
    : activity.uploading
      ? "A enviar fotografias…"
      : dirty
        ? "Por guardar"
        : "";
  const actions = form && (
    <>
      <Button
        variant="outline"
        disabled={busy || activity.uploading || (!dirty && stored.length > 0)}
        onClick={() => void submit(form, "save")}
      >
        Guardar
      </Button>
      <Button
        variant="outline"
        disabled={busy || activity.uploading}
        onClick={() => void submit(form, "preview")}
      >
        Pré-visualizar
      </Button>
      <Button
        disabled={busy || activity.uploading || !pending}
        onClick={() => void submit(form, "publish")}
      >
        {busy && <Spinner />} Publicar
      </Button>
    </>
  );
  return (
    <>
      <header className="sticky top-0 z-10 border-b bg-background">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5">
          {form ? (
            <>
              <Button variant="ghost" className="-ml-4" disabled={busy} onClick={() => void back()}>
                <ArrowLeftIcon /> {tab === "projects" ? "Projetos" : "Páginas"}
              </Button>
              <div className="flex items-center gap-2">
                <span role="status" className="mr-2 text-sm text-muted-foreground">
                  {state}
                </span>
                <div className="flex gap-2 max-md:hidden">{actions}</div>
              </div>
            </>
          ) : (
            <>
              <span className="shrink-0 tracking-[0.14em] sm:text-lg">a de alma</span>
              <nav className="flex items-center max-sm:-mr-1.5 max-sm:*:px-1.5 sm:-mr-3">
                <Button
                  variant="ghost"
                  size="sm"
                  nativeButton={false}
                  render={<a href="/pt" target="_blank" rel="noreferrer" />}
                >
                  Ver site
                </Button>
                {admin && (
                  <Button
                    variant="ghost"
                    size="sm"
                    nativeButton={false}
                    render={<a href="/_emdash/admin" target="_blank" rel="noreferrer" />}
                  >
                    Administração
                  </Button>
                )}
                <Button variant="ghost" size="sm" disabled={busy} onClick={() => void leave()}>
                  Sair
                </Button>
              </nav>
            </>
          )}
        </div>
        {error && (
          // Inside the sticky header, so a failure shows wherever the form is scrolled.
          <div
            role="alert"
            className="border-t border-destructive/40 bg-background text-destructive"
          >
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-5 py-3">
              {error}
              {!form && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => arrive({ view: tab })}
                >
                  Tentar novamente
                </Button>
              )}
            </div>
          </div>
        )}
      </header>
      <main className={"mx-auto max-w-6xl px-5 pt-10 " + (form ? "pb-32 md:pb-16" : "pb-16")}>
        {!form ? (
          <>
            <h1 ref={heading} tabIndex={-1} className="sr-only">
              Editar o site
            </h1>
            <div className="flex min-h-16 flex-wrap items-start justify-between gap-4 pb-6">
              <div className="flex gap-6 text-4xl tracking-tight" role="group" aria-label="Secções">
                {(["projects", "pages"] as const).map((key) => (
                  <button
                    type="button"
                    key={key}
                    aria-pressed={tab === key}
                    className="rounded-sm underline-offset-8 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 aria-pressed:underline aria-[pressed=false]:text-muted-foreground"
                    onClick={() => tab !== key && visit({ view: key })}
                  >
                    {key === "projects" ? "Projetos" : "Páginas"}
                  </button>
                ))}
              </div>
              {tab === "projects" && (
                <Button disabled={busy} onClick={() => visit({ view: "new" })}>
                  <PlusIcon /> Novo projeto
                </Button>
              )}
            </div>
            {tab === "projects" ? (
              <ul className="border-t">
                {locals.map(({ key, data }) => (
                  <li key={key} className="flex items-center gap-2 border-b">
                    <button
                      type="button"
                      className={ROW + " -ml-4 min-w-0 flex-1"}
                      disabled={busy}
                      onClick={() => visit({ view: "draft", id: key.slice(prefix.length) })}
                    >
                      <span className="flex h-16 w-22 shrink-0 items-center justify-center rounded-md bg-muted">
                        <PencilIcon className="size-4" aria-hidden="true" />
                      </span>
                      <span className="flex min-w-0 flex-1 flex-wrap items-center justify-between gap-x-5 gap-y-1">
                        <span className="truncate text-lg">{data.title || "Sem nome"}</span>
                        <Badge variant="outline">Só neste dispositivo</Badge>
                      </span>
                    </button>
                    <Button
                      size="icon"
                      variant="ghost"
                      disabled={busy}
                      aria-label={"Apagar o rascunho " + (data.title || "sem nome")}
                      onClick={() => void discard(key)}
                    >
                      <Trash2Icon />
                    </Button>
                  </li>
                ))}
                {projects.map((item) => {
                  const data = projectFields.safeParse(item.data).data;
                  const image = data?.images[0];
                  return (
                    <li key={item.id} className="border-b">
                      <button
                        type="button"
                        className={FULL_ROW}
                        disabled={busy}
                        onClick={() => visit({ view: "project", id: item.slug ?? item.id })}
                      >
                        <span className="w-22 shrink-0">
                          {image && <Crop photo={cover(image)} slot="carousel" />}
                        </span>
                        <span className="grid min-w-0 flex-1 gap-x-6 md:grid-cols-[1.4fr_1fr_1fr] md:items-center">
                          <span className="truncate text-lg">{data?.title || item.slug}</span>
                          <span className="truncate text-muted-foreground">{data?.location}</span>
                          <span className="text-muted-foreground">
                            {data?.date} · {data && states[data.sale_status]}
                          </span>
                        </span>
                        <span className="flex justify-end md:w-24">
                          <Status item={item} />
                        </span>
                      </button>
                    </li>
                  );
                })}
                {!projects.length && !locals.length && !error && (
                  <li>
                    <Empty>
                      {busy ? (
                        <Spinner className="size-6" />
                      ) : (
                        <EmptyHeader>
                          <EmptyTitle>Ainda não há projetos</EmptyTitle>
                          <EmptyDescription>Crie o primeiro em Novo projeto.</EmptyDescription>
                        </EmptyHeader>
                      )}
                    </Empty>
                  </li>
                )}
              </ul>
            ) : (
              <ul className="border-t">
                {pages.map((entry) => {
                  return (
                    <li key={entry.slug} className="border-b">
                      <button
                        type="button"
                        className={FULL_ROW + " min-h-20"}
                        disabled={busy || !entry.pt || !entry.en}
                        onClick={() => visit({ view: "page", id: entry.slug })}
                      >
                        <span className="min-w-0 flex-1 text-lg">{entry.title}</span>
                        <PageStatus pt={entry.pt} en={entry.en} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3 pb-8">
              <h1
                ref={heading}
                tabIndex={-1}
                className="text-4xl tracking-tight wrap-anywhere outline-none"
              >
                {title}
              </h1>
              {form.kind !== "projects" ? (
                <PageStatus pt={form.saved.pt.item} en={form.saved.en.item} />
              ) : form.saved ? (
                <Status item={form.saved.item} />
              ) : (
                <Badge variant="outline">Novo</Badge>
              )}
            </div>
            <fieldset key={form.session} className="min-w-0" disabled={busy}>
              {form.kind === "projects" ? (
                <ProjectForm
                  data={form.data}
                  problems={problems}
                  change={(next) =>
                    change((f) =>
                      f.kind === "projects" ? { ...f, data: patched(f.data, next) } : f,
                    )
                  }
                  onActivity={setActivity}
                  disabled={busy}
                />
              ) : form.kind === "pages" ? (
                <PageForm
                  about={form.saved.pt.item.slug === "about"}
                  data={form.data}
                  problems={problems}
                  change={(next) =>
                    change((f) => (f.kind === "pages" ? { ...f, data: patched(f.data, next) } : f))
                  }
                  onActivity={setActivity}
                  disabled={busy}
                />
              ) : (
                <SiteForm
                  data={form.data}
                  problems={problems}
                  change={(next) =>
                    change((f) =>
                      f.kind === "site_copy" ? { ...f, data: patched(f.data, next) } : f,
                    )
                  }
                />
              )}
            </fieldset>
            <div className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-3 gap-2 border-t bg-background p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] *:px-2 md:hidden">
              {actions}
            </div>
            {preview && form.saved && (
              <Preview
                kind={form.kind}
                saved={form.kind === "projects" ? { pt: form.saved, en: form.saved } : form.saved}
                close={() => shown.current && history.leave({ ...shown.current, preview: false })}
              />
            )}
          </>
        )}
      </main>
      {dialog}
      <Toaster />
    </>
  );
}
