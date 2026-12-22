import type { Locale } from "../i18n/ui";
import type { ProjectFields, PageFields, SiteFields } from "./model";
import { states } from "./model";
import Photos, { move } from "./Photos";

interface Props<T> {
  data: T;
  change: (data: T) => void;
  onBusy: (busy: boolean) => void;
  onGenerating: (active: boolean) => void;
}

export function ProjectForm({ data, change, onBusy, onGenerating }: Props<ProjectFields>) {
  function field(key: "title" | "location" | "date" | "end_date", label: string, year = false) {
    return (
      <label>
        {label}
        <input
          inputMode={year ? "numeric" : "text"}
          maxLength={year ? 4 : 180}
          value={data[key]}
          onChange={(e) => change({ ...data, [key]: e.target.value })}
        />
      </label>
    );
  }
  return (
    <>
      <section>
        <h2>Informação geral</h2>
        <div className="grid">
          {field("title", "Nome do projeto")}
          {field("location", "Localização")}
          {field("date", "Ano de início", true)}
          {field("end_date", "Ano de conclusão (opcional)", true)}
        </div>
        <fieldset className="states">
          <legend>Estado do projeto</legend>
          {(["ongoing", "on_sale", "sold"] as const).map((key) => (
            <label key={key}>
              <input
                type="radio"
                name="estado"
                checked={key === data.sale_status}
                onChange={() => change({ ...data, sale_status: key })}
              />
              {states[key]}
            </label>
          ))}
        </fieldset>
      </section>
      <Photos
        images={data.images}
        project={data}
        onProject={change}
        onChange={(images) => change({ ...data, images })}
        onBusy={onBusy}
        onGenerating={onGenerating}
      />
      <section>
        <h2>Descrição</h2>
        <label>
          Português
          <textarea
            rows={6}
            lang="pt-PT"
            value={data.description_pt}
            onChange={(e) => change({ ...data, description_pt: e.target.value })}
          />
        </label>
        <label>
          Inglês
          <textarea
            rows={6}
            lang="en"
            value={data.description_en}
            onChange={(e) => change({ ...data, description_en: e.target.value })}
          />
        </label>
      </section>
    </>
  );
}

export function PageForm({
  data,
  change,
  onBusy,
  onGenerating,
  about,
  locale,
}: Props<PageFields> & { about: boolean; locale: Locale }) {
  const rows = data.paragraphs;
  function set(paragraphs: PageFields["paragraphs"]) {
    change({ ...data, paragraphs });
  }
  return (
    <>
      <section>
        <h2>Texto da página</h2>
        <label>
          Título
          <input value={data.title} onChange={(e) => change({ ...data, title: e.target.value })} />
        </label>
        {rows.map((row, i) => (
          <div key={i}>
            <label>
              Parágrafo {i + 1}
              <textarea
                rows={4}
                value={row.text}
                onChange={(e) => set(rows.with(i, { text: e.target.value }))}
              />
            </label>
            <div className="tools">
              <button
                type="button"
                aria-label={"Subir parágrafo " + (i + 1)}
                disabled={!i}
                onClick={() => set(move(rows, i, i - 1))}
              >
                ↑
              </button>
              <button
                type="button"
                aria-label={"Descer parágrafo " + (i + 1)}
                disabled={i === rows.length - 1}
                onClick={() => set(move(rows, i, i + 1))}
              >
                ↓
              </button>
              <button
                type="button"
                className="remove"
                disabled={rows.length === 1}
                onClick={() => set(rows.filter((_, idx) => idx !== i))}
              >
                Retirar
              </button>
            </div>
          </div>
        ))}
        <button type="button" onClick={() => set([...rows, { text: "" }])}>
          + Adicionar parágrafo
        </button>
      </section>
      {about && (
        <Photos
          images={data.images}
          locale={locale}
          onBusy={onBusy}
          onGenerating={onGenerating}
          onChange={(images) => change({ ...data, images })}
        />
      )}
    </>
  );
}

export function SiteForm({ data, change }: Pick<Props<SiteFields>, "data" | "change">) {
  return (
    <section>
      <h2>Identidade do site</h2>
      <label>
        Nome do site
        <input
          value={data.site_name}
          onChange={(e) => change({ ...data, site_name: e.target.value })}
        />
      </label>
      <label>
        Slogan
        <input
          value={data.site_slogan}
          onChange={(e) => change({ ...data, site_slogan: e.target.value })}
        />
      </label>
      <label>
        Texto da página inicial
        <textarea
          rows={6}
          value={data.description}
          onChange={(e) => change({ ...data, description: e.target.value })}
        />
      </label>
      <p>Este texto também aparece na descrição do site nos motores de pesquisa.</p>
    </section>
  );
}
