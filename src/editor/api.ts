import { z } from "astro/zod";

import { editableValues, itemSchema, mediaPath, savedSchema } from "./model";
import type { Collection, Item, Saved } from "./model";

const problem = z.object({ error: z.object({ code: z.string() }) });
const list = z.object({ items: z.array(itemSchema), nextCursor: z.string().nullish() });
const upload = z.object({
  item: z.object({
    id: z.string(),
    url: mediaPath,
    storageKey: z.string(),
    filename: z.string(),
    mimeType: z.string(),
    width: z.number().nullish(),
    height: z.number().nullish(),
    alt: z.string().nullish(),
  }),
});

async function request(path: string, method = "GET", body?: object) {
  const response = await fetch("/_emdash/api/" + path, {
    method,
    headers: {
      "X-EmDash-Request": "1",
      ...(body ? { "Content-Type": "application/json" } : null),
    },
    body: JSON.stringify(body),
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(30_000),
  });
  return unwrap(response);
}

async function unwrap(response: Response) {
  if (response.status === 413) {
    throw new Error("A fotografia é demasiado grande. Escolha um ficheiro mais pequeno.");
  }
  // A sign-in response can be empty or HTML, so check it before parsing.
  if (response.status === 401) {
    throw new Error("A sessão terminou. Inicie sessão noutro separador e volte a tentar.");
  }
  const result: unknown = await response.json();
  if (!response.ok) {
    const code = problem.safeParse(result).data?.error.code;
    if (code === "ENTRY_LOCKED") {
      throw new Error("Outra pessoa está a editar este conteúdo. Tente novamente mais tarde.");
    }
    if (code?.includes("SLUG")) {
      throw new Error("Já existe um projeto com este nome. Escolha um nome diferente.");
    }
    if (response.status === 409) {
      throw new Error(
        "Esta versão já foi alterada. Copie as suas alterações e volte a abrir a página.",
      );
    }

    if (response.status === 403) {
      throw new Error("Não tem permissão para fazer esta alteração.");
    }
    throw new Error("Não foi possível concluir o pedido. Verifique os campos e tente novamente.");
  }
  return z.object({ data: z.unknown() }).parse(result).data;
}

export function failure(error: unknown) {
  if (error instanceof Error && error.name === "ZodError") {
    return "Não foi possível ler estes dados. Atualize a página antes de continuar.";
  }
  if (error instanceof Error && error.name === "TimeoutError") {
    return "O pedido demorou demasiado. Verifique se as alterações ficaram guardadas.";
  }
  if (error instanceof Error && error.name === "AbortError") {
    return "Pedido cancelado.";
  }
  if (error instanceof Error && error.name === "Error") {
    return error.message;
  }
  return "Não foi possível confirmar a operação. Verifique a ligação e tente novamente.";
}

export async function entries(collection: Collection) {
  const items: Array<Item> = [];
  const params = new URLSearchParams({ limit: "100" });
  if (collection === "projects") {
    params.set("locale", "en");
  }
  for (;;) {
    const page = list.parse(await request("content/" + collection + "?" + params.toString()));
    items.push(...page.items);
    if (!page.nextCursor) {
      return items;
    }
    params.set("cursor", page.nextCursor);
  }
}

function entryPath(collection: Collection, item: Item, action = "") {
  return (
    "content/" + collection + "/" + encodeURIComponent(item.id) + action + "?locale=" + item.locale
  );
}
export async function read(collection: Collection, item: Item) {
  return savedSchema.parse(await request(entryPath(collection, item)));
}
export async function save(
  collection: Collection,
  current: Saved | null,
  data: object,
  slug: string,
) {
  // PUT stages fields as a revision. Sending status=draft here would unpublish.
  const result = current
    ? await request(entryPath(collection, current.item), "PUT", { data, _rev: current._rev })
    : await request("content/projects", "POST", { data, slug, locale: "en", status: "draft" });
  const saved = savedSchema.parse(result);
  if (
    current &&
    (saved.item.id !== current.item.id ||
      saved.item.locale !== current.item.locale ||
      saved.item.slug !== current.item.slug ||
      JSON.stringify(editableValues(collection, data)) !==
        JSON.stringify(editableValues(collection, saved.item.data)))
  ) {
    throw new Error(
      "A versão guardada não corresponde às suas alterações. Copie o texto e volte a abrir a página.",
    );
  }
  return saved;
}
export function previewUrl(kind: Collection, saved: Saved, locale = saved.item.locale) {
  const params = new URLSearchParams({
    tipo: kind,
    id: saved.item.id,
    idioma: locale,
    versao: saved._rev,
    endereco: saved.item.slug ?? "",
  });
  return "/editar/prever?" + params.toString();
}
export async function publish(collection: Collection, current: Saved) {
  // REST reads hide staged slug changes. Confirm the full draft before
  // promoting the same revision, even if the user skipped preview.
  const check = await fetch(previewUrl(collection, current) + "&verificar=1", {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(30_000),
  });
  if (check.status !== 204) {
    throw new Error(
      check.status === 409
        ? "A versão ou o endereço mudou. Volte à lista e abra o rascunho novamente."
        : "Não foi possível verificar o rascunho. Confirme a sessão e tente novamente.",
    );
  }
  await request(entryPath(collection, current.item, "/publish"), "POST", { _rev: current._rev });
}
export function fileProblem(file: File) {
  if (!/^image\/(jpeg|png|webp|avif)$/.test(file.type)) {
    return "Escolha uma imagem JPEG, PNG, WebP ou AVIF.";
  }
  return file.size > 50 * 1024 * 1024 ? "Escolha uma fotografia com menos de 50 MB." : "";
}

const STALLED = 60_000;
// fetch cannot report upload progress. Limit the time without progress, not the
// total, so a large photo on a slow connection can still finish.
function send(form: FormData, signal: AbortSignal, onProgress: (share: number) => void) {
  return new Promise<XMLHttpRequest>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let timer: ReturnType<typeof setTimeout>;
    function settle(result: () => void) {
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      result();
    }
    function stop(reason: unknown) {
      settle(() => reject(reason));
      xhr.abort();
    }
    function cancel() {
      stop(signal.reason);
    }
    function wait() {
      clearTimeout(timer);
      timer = setTimeout(() => stop(new DOMException("stalled", "TimeoutError")), STALLED);
    }
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }
    signal.addEventListener("abort", cancel);
    xhr.upload.addEventListener("progress", (event) => {
      wait();
      if (event.lengthComputable) {
        onProgress(event.loaded / event.total);
      }
    });
    xhr.addEventListener("load", () => settle(() => resolve(xhr)));
    xhr.addEventListener("error", () => settle(() => reject(new TypeError("network"))));
    xhr.open("POST", "/_emdash/api/media");
    xhr.setRequestHeader("X-EmDash-Request", "1");
    wait();
    xhr.send(form);
  });
}

export async function uploadPhoto(
  file: File,
  signal: AbortSignal,
  onProgress: (share: number) => void,
) {
  const form = new FormData();
  form.set("file", file);
  const { responseText, status } = await send(form, signal, onProgress);
  const {
    item: { url, alt, storageKey, ...rest },
  } = upload.parse(await unwrap(new Response(responseText || null, { status })));
  return {
    image: { ...rest, provider: "local", src: url, alt: alt ?? "", meta: { storageKey } },
    alt: alt ?? "",
  };
}
export async function logout() {
  await request("auth/logout", "POST");
}
