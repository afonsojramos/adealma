import { ArrowDownIcon, ArrowUpIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useId } from "react";

import { Button } from "@/editor/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel, FieldTitle } from "@/editor/ui/field";
import { Input } from "@/editor/ui/input";
import { Textarea } from "@/editor/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/editor/ui/toggle-group";

import { move } from "./gallery";
import type { Change } from "./gallery";
import type { Problems, ProjectFields } from "./model";
import { states } from "./model";
import Photos from "./Photos";
import type { Activity } from "./Photos";
import { Section } from "./Section";
import { LOCALES, SITE_TEXTS } from "./translations";
import type { Both, PageTexts, SiteTexts } from "./translations";

interface Props<T> {
  data: T;
  change: Change<T>;
  problems: Problems;
  onActivity: (activity: Activity) => void;
  disabled: boolean;
}

function Text({
  label,
  about,
  value,
  onChange,
  problem,
  hint,
  rows,
  ...input
}: {
  label: string;
  /** Names the field for screen readers when its label is only a language. */
  about?: string;
  value: string;
  onChange: (value: string) => void;
  problem?: string;
  hint?: string;
  /** Set for text that runs over several lines. */
  rows?: number;
} & Pick<React.ComponentProps<"input">, "lang" | "inputMode" | "maxLength" | "className">) {
  const id = useId();
  const shared = {
    id,
    value,
    lang: input.lang,
    "aria-invalid": !!problem,
    "aria-describedby": problem ? id + "-problem" : undefined,
  };
  return (
    <Field data-invalid={!!problem} className={input.className}>
      <FieldLabel htmlFor={id}>
        {label}
        {about && <span className="sr-only">, {about}</span>}
      </FieldLabel>
      {rows ? (
        <Textarea
          {...shared}
          style={{ minHeight: rows * 1.5 + 1.1 + "rem" }}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <Input
          {...shared}
          inputMode={input.inputMode}
          maxLength={input.maxLength}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      {hint && <FieldDescription>{hint}</FieldDescription>}
      <FieldError id={id + "-problem"}>{problem}</FieldError>
    </Field>
  );
}

export function ProjectForm({ data, change, problems, ...photos }: Props<ProjectFields>) {
  const field = (
    key: "title" | "location" | "date" | "end_date" | "description_pt" | "description_en",
  ) => ({
    value: data[key],
    problem: problems[key],
    onChange: (value: string) => change({ [key]: value }),
  });
  return (
    <>
      <Section title="Projeto">
        <div className="grid gap-5 sm:grid-cols-2">
          <Text label="Nome" maxLength={180} {...field("title")} />
          <Text label="Localização" maxLength={180} {...field("location")} />
          <Text label="Ano de início" inputMode="numeric" maxLength={4} {...field("date")} />
          <Text
            label="Ano de conclusão (opcional)"
            inputMode="numeric"
            maxLength={4}
            {...field("end_date")}
          />
          <Field className="sm:col-span-2">
            <FieldTitle>Estado</FieldTitle>
            <ToggleGroup
              aria-label="Estado do projeto"
              variant="outline"
              className="!w-fit flex-wrap"
              value={[data.sale_status]}
              onValueChange={(value) => {
                const next = (["ongoing", "on_sale", "sold"] as const).find(
                  (key) => key === value[0],
                );
                if (next) {
                  change({ sale_status: next });
                }
              }}
            >
              {(["ongoing", "on_sale", "sold"] as const).map((key) => (
                <ToggleGroupItem key={key} value={key}>
                  {states[key]}
                </ToggleGroupItem>
              ))}
            </ToggleGroup>
          </Field>
        </div>
      </Section>
      <Photos project data={data} change={change} problems={problems} {...photos} />
      <Section title="Descrição" hint="O texto que apresenta o projeto, nas duas línguas do site.">
        <div className="grid gap-5 md:grid-cols-2">
          <Text label="Português" lang="pt-PT" rows={7} {...field("description_pt")} />
          <Text label="Inglês" lang="en" rows={7} {...field("description_en")} />
        </div>
      </Section>
    </>
  );
}

/** The same text in both languages, next to each other when there is room. */
function Pair({
  title,
  name,
  text,
  change,
  problems,
  rows,
  hint,
  children,
}: {
  title: string;
  name: string;
  text: Both<string>;
  change: (text: Both<string>) => void;
  problems: Problems;
  rows?: number;
  hint?: string;
  children?: React.ReactNode;
}) {
  return (
    <div role="group" aria-label={title} className="flex flex-col gap-3">
      <div className="flex min-h-9 items-center justify-between">
        <h3>{title}</h3>
        {children}
      </div>
      <div className="grid gap-5 md:grid-cols-2">
        {LOCALES.map((locale) => (
          <Text
            key={locale}
            label={locale === "pt" ? "Português" : "Inglês"}
            about={title.toLowerCase()}
            lang={locale === "pt" ? "pt-PT" : "en"}
            rows={rows}
            value={text[locale]}
            problem={problems[name + "-" + locale]}
            onChange={(value) => change({ ...text, [locale]: value })}
          />
        ))}
      </div>
      {hint && <FieldDescription>{hint}</FieldDescription>}
    </div>
  );
}

export function PageForm({
  data,
  change,
  problems,
  about,
  ...photos
}: Props<PageTexts> & { about: boolean }) {
  const rows = data.paragraphs;
  // Typing in one language must not undo what just changed in the other.
  const edit = (update: (rows: PageTexts["paragraphs"]) => PageTexts["paragraphs"]) =>
    change((latest) => ({ paragraphs: update(latest.paragraphs) }));
  return (
    <>
      <Section title="Texto" hint="Cada texto nas duas línguas do site.">
        <div className="flex flex-col gap-8">
          <Pair
            title="Título"
            name="title"
            text={data.title}
            problems={problems}
            change={(title) => change({ title })}
          />
          {rows.map((row, i) => (
            <Pair
              key={i}
              title={"Parágrafo " + (i + 1)}
              name={"paragraph-" + i}
              rows={5}
              text={row}
              problems={problems}
              change={(text) => edit((latest) => latest.with(i, text))}
            >
              <div className="flex gap-1">
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={"Subir parágrafo " + (i + 1)}
                  disabled={!i}
                  onClick={() => edit((latest) => move(latest, i, i - 1))}
                >
                  <ArrowUpIcon />
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={"Descer parágrafo " + (i + 1)}
                  disabled={i === rows.length - 1}
                  onClick={() => edit((latest) => move(latest, i, i + 1))}
                >
                  <ArrowDownIcon />
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={"Retirar parágrafo " + (i + 1)}
                  disabled={rows.length === 1}
                  onClick={() => edit((latest) => latest.toSpliced(i, 1))}
                >
                  <Trash2Icon />
                </Button>
              </div>
            </Pair>
          ))}
          <Button
            variant="outline"
            className="self-start"
            aria-invalid={!!problems.paragraphs}
            aria-describedby={problems.paragraphs ? "no-paragraphs" : undefined}
            onClick={() => edit((latest) => [...latest, { pt: "", en: "" }])}
          >
            <PlusIcon /> Adicionar parágrafo
          </Button>
          <FieldError id="no-paragraphs">{problems.paragraphs}</FieldError>
        </div>
      </Section>
      {about && <Photos data={data} change={change} {...photos} />}
    </>
  );
}

const SITE_FIELDS = {
  site_name: { title: "Nome do site" },
  site_slogan: { title: "Slogan" },
  description: {
    title: "Texto da página inicial",
    rows: 7,
    hint: "Também aparece nos resultados dos motores de pesquisa.",
  },
};
export function SiteForm({
  data,
  change,
  problems,
}: Pick<Props<SiteTexts>, "data" | "change" | "problems">) {
  return (
    <Section title="Identidade" hint="Cada texto nas duas línguas do site.">
      <div className="flex flex-col gap-8">
        {SITE_TEXTS.map((name) => (
          <Pair
            key={name}
            {...SITE_FIELDS[name]}
            name={name}
            text={data[name]}
            problems={problems}
            change={(text) => change({ [name]: text })}
          />
        ))}
      </div>
    </Section>
  );
}
