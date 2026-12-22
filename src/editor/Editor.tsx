import { useCallback, useEffect, useRef, useState } from "react";

import type { Locale } from "../i18n/ui";
import { entries, failure, logout, previewUrl, publish, read, save } from "./api";
import { PageForm, ProjectForm, SiteForm } from "./Fields";
import { patched } from "./gallery";
import {
  editProject,
  saveLocalDraft,
  pageFields,
  groupPages,
  projectData,
  projectFields,
  projectProblem,
  projectSlug,
  siteFields,
  states,
} from "./model";
import type { Collection, Item, PageFields, ProjectFields, Saved, SiteFields } from "./model";
import { Crop } from "./PhotoPanel";
import { IDLE } from "./Photos";

type Form =
  | { kind: "projects"; data: ProjectFields }
  | { kind: "pages"; data: PageFields }
  | { kind: "site_copy"; data: SiteFields };
type Editing = Form & { saved: Saved | null; localKey?: string };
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
function validate(form: Form) {
  const { kind, data } = form;
  if (kind === "projects") {
    return projectProblem(data);
  }
  if (kind === "site_copy") {
    return data.site_name.trim() && data.site_slogan.trim() && data.description.trim()
      ? ""
      : "Preencha o nome, o slogan e o texto da página inicial.";
  }
  if (
    !data.title.trim() ||
    !data.paragraphs.length ||
    data.paragraphs.some((p) => !p.text.trim())
  ) {
    return "Preencha o título e todos os parágrafos.";
  }
  return data.images.some((s) => !s.alt.trim()) ? "Descreva cada fotografia." : "";
}
function language(locale: Locale) {
  return locale === "pt" ? "Português" : "Inglês";
}
function badge(item: Item) {
  if (item.status !== "published") {
    return <small>Rascunho</small>;
  }
  return item.draftRevisionId ? <small>Alterações por publicar</small> : null;
}
function LanguageToggle({
  locale,
  select,
  disabled = false,
  missing,
}: {
  locale: Locale;
  select: (locale: Locale) => void;
  disabled?: boolean;
  missing?: Locale;
}) {
  return (
    <div className="languages" role="group" aria-label="Idioma">
      {(["pt", "en"] as const).map((option) => (
        <button
          type="button"
          key={option}
          disabled={disabled || missing === option}
          aria-pressed={option === locale}
          onClick={() => select(option)}
        >
          {language(option)}
        </button>
      ))}
    </div>
  );
}
function Preview({ saved, kind, close }: { saved: Saved; kind: Collection; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [locale, setLocale] = useState<Locale>(kind === "projects" ? "pt" : saved.item.locale);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog ref={ref} aria-label="Pré-visualização" onClose={close}>
      <div className="bar">
        {kind === "projects" ? (
          <LanguageToggle locale={locale} select={setLocale} />
        ) : (
          <span>{language(locale)}</span>
        )}
        <button type="button" onClick={close}>
          Voltar à edição
        </button>
      </div>
      <iframe title="Pré-visualização do rascunho" src={previewUrl(kind, saved, locale)} />
    </dialog>
  );
}

export default function Editor({ admin, userId }: { admin: boolean; userId: string }) {
  const prefix = "adealma:projeto:" + userId + ":";
  const [tab, setTab] = useState<"Projetos" | "Páginas">("Projetos");
  const [projects, setProjects] = useState<Array<Item>>([]);
  const [pages, setPages] = useState<ReturnType<typeof groupPages>>([]);
  const [pageLocale, setPageLocale] = useState<Locale>("pt");
  const [locals, setLocals] = useState<Array<LocalDraft>>([]);
  const [form, setForm] = useState<Editing | null>(null);
  const [dirty, setDirty] = useState(false);
  const [activity, setActivity] = useState(IDLE);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [preview, setPreview] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const signedOut = useRef(false);

  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await task();
    } catch (error_) {
      setError(failure(error_));
    } finally {
      setBusy(false);
    }
  }
  const refresh = useCallback(
    () =>
      Promise.all([entries("projects"), entries("pages"), entries("site_copy")]).then(
        ([list, articles, site]) => {
          setLocals(localDrafts(prefix));
          setProjects(list);
          setPages(groupPages(articles, site));
        },
      ),
    [prefix],
  );
  useEffect(() => {
    void refresh()
      .catch((error_: unknown) => setError(failure(error_)))
      .finally(() => setBusy(false));
  }, [refresh]);
  // Failed uploads exist only in this form until they are sent again.
  const unsent = activity.uploading || activity.failed;
  const working = activity.uploading || activity.generating;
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
  function show(next: Editing | null) {
    setForm(next);
    if (next?.saved && next.kind !== "projects") {
      setPageLocale(next.saved.item.locale);
    }
    setDirty(false);
    setError("");
    setNotice("");
    window.scrollTo(0, 0);
    requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }));
  }
  // Uploads and descriptions can finish between a keystroke and its render.
  function change(update: (current: Editing) => Editing) {
    setForm((current) => current && update(current));
    setDirty(true);
    setNotice("");
    setError("");
  }
  function open(kind: Collection, item: Item) {
    void run(async () => {
      const saved = await read(kind, item);
      if (
        saved.item.locale !== item.locale ||
        saved.item.id !== item.id ||
        (kind !== "projects" && saved.item.slug !== item.slug)
      ) {
        throw new Error("Não foi possível abrir esta versão. Volte à lista e tente novamente.");
      }
      const fields = saved.item.data;
      if (kind === "projects") {
        show({ kind, saved, data: editProject(projectFields.parse(fields)) });
      } else if (kind === "pages") {
        show({ kind, saved, data: pageFields.parse(fields) });
      } else {
        show({ kind, saved, data: siteFields.parse(fields) });
      }
    });
  }
  function canLeave() {
    return (!dirty && !unsent) || window.confirm("Sair sem guardar as alterações?");
  }
  function back() {
    if (!canLeave()) {
      return;
    }
    show(null);
    void run(refresh);
  }
  function discard(key: string) {
    if (!window.confirm("Apagar este rascunho do dispositivo?")) {
      return;
    }
    try {
      localStorage.removeItem(key);
      setLocals(localDrafts(prefix));
    } catch {
      setError("Não foi possível apagar o rascunho deste dispositivo.");
    }
  }
  function submit(current: Editing, action: "save" | "preview" | "publish") {
    const problem = validate(current);
    if (problem) {
      if (action === "save" && !current.saved && current.kind === "projects") {
        try {
          const localKey = saveLocalDraft(localStorage, prefix, current.data, current.localKey);
          setForm({ ...current, localKey });
          setDirty(false);
          setError("");
          setNotice(
            "Rascunho guardado apenas neste dispositivo. Complete os campos para o guardar no site.",
          );
        } catch {
          setError(
            "Não foi possível guardar neste dispositivo. Complete os campos para guardar no site.",
          );
        }
      } else {
        setError(problem);
        setNotice("");
      }
      return;
    }
    if (
      action === "publish" &&
      !window.confirm(
        (activity.failed ? "Há fotografias que não foram enviadas. " : "") +
          (current.kind === "projects"
            ? "Publicar este projeto em português e inglês?"
            : "Publicar as alterações em " + language(pageLocale).toLowerCase() + "?"),
      )
    ) {
      return;
    }
    void run(async () => {
      let { saved } = current;
      if (!saved || dirty) {
        const data = current.kind === "projects" ? projectData(current.data) : current.data;
        const slug = current.kind === "projects" ? projectSlug(current.data.title, projects) : "";
        saved = await save(current.kind, saved, data, slug);
        setForm({ ...current, saved, localKey: undefined });
        setDirty(false);
        if (current.localKey) {
          try {
            localStorage.removeItem(current.localKey);
          } catch {
            setError("A cópia deste dispositivo continua guardada.");
          }
        }
      }
      if (action === "publish") {
        await publish(current.kind, saved);
        show(null);
        setNotice("Publicado com sucesso.");
        await refresh();
      } else {
        setNotice(
          saved.item.status === "published" && !saved.item.draftRevisionId
            ? "Versão publicada."
            : "Rascunho guardado no site.",
        );
        setPreview(action === "preview");
      }
    });
  }
  const message = (
    <div className="message" aria-live="polite">
      {error ? (
        <span role="alert">{error}</span>
      ) : activity.uploading ? (
        "A enviar fotografias…"
      ) : activity.generating ? (
        "A gerar descrições…"
      ) : busy ? (
        "A aguardar…"
      ) : (
        notice || (dirty ? "Alterações por guardar" : "")
      )}
    </div>
  );
  const page =
    form && form.kind !== "projects"
      ? pages.find((p) => p.slug === form.saved?.item.slug)
      : undefined;
  const title = form?.kind === "projects" ? form.data.title || "Novo projeto" : page?.title;
  function switchPage(locale: Locale) {
    const item = page?.[locale];
    if (!page || !item || locale === pageLocale) {
      return;
    }
    if (
      (dirty || unsent) &&
      !window.confirm("Mudar de idioma e perder as alterações por guardar?")
    ) {
      return;
    }
    open(page.kind, item);
  }
  const pending =
    dirty ||
    !form?.saved ||
    form.saved.item.status !== "published" ||
    !!form.saved.item.draftRevisionId;
  return (
    <>
      <header className="bar">
        <strong>a de alma</strong>
        <nav>
          <a href="/pt" target="_blank" rel="noreferrer">
            Ver site ↗
          </a>
          {admin && (
            <a href="/_emdash/admin" target="_blank" rel="noreferrer">
              Administração ↗
            </a>
          )}
          <button
            type="button"
            className="plain"
            disabled={busy}
            onClick={() => {
              if (canLeave()) {
                void run(async () => {
                  await logout();
                  // The user already confirmed leaving before signing out.
                  signedOut.current = true;
                  window.location.replace("/pt");
                });
              }
            }}
          >
            Sair
          </button>
        </nav>
      </header>
      <main>
        {!form ? (
          <>
            <div className="bar tabs">
              <h1 ref={heading} tabIndex={-1}>
                {(["Projetos", "Páginas"] as const).map((label) => (
                  <button
                    type="button"
                    className="plain"
                    key={label}
                    aria-pressed={tab === label}
                    onClick={() => setTab(label)}
                  >
                    {label}
                  </button>
                ))}
              </h1>
              {tab === "Projetos" ? (
                <button
                  type="button"
                  className="primary"
                  disabled={busy}
                  onClick={() =>
                    show({
                      kind: "projects",
                      saved: null,
                      data: projectFields.parse({ date: String(new Date().getFullYear()) }),
                    })
                  }
                >
                  + Novo projeto
                </button>
              ) : (
                <LanguageToggle locale={pageLocale} select={setPageLocale} disabled={busy} />
              )}
            </div>
            {message}
            {error && (
              <button type="button" disabled={busy} onClick={() => void run(refresh)}>
                Tentar novamente
              </button>
            )}
            {tab === "Projetos" ? (
              <>
                {locals.map(({ key, data }) => (
                  <div key={key} className="bar local">
                    <button
                      type="button"
                      className="plain"
                      disabled={busy}
                      onClick={() => show({ kind: "projects", saved: null, localKey: key, data })}
                    >
                      {data.title || "Sem nome"} <small>Guardado neste dispositivo</small>
                    </button>
                    <button
                      type="button"
                      className="remove"
                      disabled={busy}
                      onClick={() => discard(key)}
                    >
                      Apagar
                    </button>
                  </div>
                ))}
                <div className="row labels">
                  <span>Nome</span>
                  <span>Localização</span>
                  <span>Ano</span>
                  <span>Estado</span>
                </div>
                {projects.map((item) => {
                  const data = projectFields.safeParse(item.data).data;
                  const image = data?.preview ?? data?.images[0]?.image;
                  return (
                    <button
                      type="button"
                      key={item.id}
                      className="row"
                      disabled={busy}
                      onClick={() => open("projects", item)}
                    >
                      <span className="name">
                        {image && <Crop photo={image} slot="carousel" />}
                        <span>
                          {data?.title || item.slug}
                          {badge(item)}
                        </span>
                      </span>
                      <span>{data?.location}</span>
                      <span>{data?.date}</span>
                      <span>{data && states[data.sale_status]}</span>
                      <span aria-hidden="true">→</span>
                    </button>
                  );
                })}
                {!projects.length && !busy && !error && (
                  <p>Crie o primeiro projeto para começar.</p>
                )}
              </>
            ) : (
              pages.map((entry) => {
                const item = entry[pageLocale];
                return (
                  <button
                    type="button"
                    className="row page"
                    key={entry.slug}
                    disabled={busy || !item}
                    onClick={() => {
                      if (item) {
                        open(entry.kind, item);
                      }
                    }}
                  >
                    <span>
                      {entry.title}
                      {item ? badge(item) : <small>Tradução indisponível</small>}
                    </span>
                    <span aria-hidden="true">→</span>
                  </button>
                );
              })
            )}
          </>
        ) : (
          <>
            <div className="bar back">
              <button type="button" className="plain" disabled={busy} onClick={back}>
                ← {tab}
              </button>
              {page && (
                <LanguageToggle
                  locale={pageLocale}
                  select={switchPage}
                  disabled={busy}
                  missing={!page.en ? "en" : !page.pt ? "pt" : undefined}
                />
              )}
            </div>
            <h1 tabIndex={-1} ref={heading}>
              {title}
            </h1>
            {form.saved && (
              <p>
                {form.saved.item.status === "published" ? "Publicado" : "Rascunho"}
                {form.saved.item.draftRevisionId && form.saved.item.status === "published"
                  ? " · Alterações por publicar"
                  : ""}
              </p>
            )}
            <fieldset key={form.kind === "projects" ? "projects" : pageLocale} disabled={busy}>
              {form.kind === "projects" ? (
                <ProjectForm
                  data={form.data}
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
                  about={form.saved?.item.slug === "about"}
                  locale={pageLocale}
                  data={form.data}
                  change={(next) =>
                    change((f) => (f.kind === "pages" ? { ...f, data: patched(f.data, next) } : f))
                  }
                  onActivity={setActivity}
                  disabled={busy}
                />
              ) : (
                <SiteForm
                  data={form.data}
                  change={(next) =>
                    change((f) =>
                      f.kind === "site_copy" ? { ...f, data: patched(f.data, next) } : f,
                    )
                  }
                />
              )}
            </fieldset>
            <footer className="bar">
              <div>
                <h2>Publicação</h2>
                {message}
              </div>
              <div className="tools">
                <button
                  type="button"
                  disabled={busy || working || (!dirty && !!form.saved)}
                  onClick={() => submit(form, "save")}
                >
                  Guardar rascunho
                </button>
                <button
                  type="button"
                  disabled={busy || working}
                  onClick={() => submit(form, "preview")}
                >
                  Pré-visualizar
                </button>
                <button
                  type="button"
                  className="primary"
                  disabled={busy || working || !pending}
                  onClick={() => submit(form, "publish")}
                >
                  Publicar
                </button>
              </div>
            </footer>
            {preview && form.saved && (
              <Preview kind={form.kind} saved={form.saved} close={() => setPreview(false)} />
            )}
          </>
        )}
      </main>
    </>
  );
}
