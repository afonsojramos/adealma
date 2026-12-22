import { ArrowDownIcon, ArrowUpIcon, PlusIcon, Trash2Icon } from "lucide-react";
import { useId } from "react";

import { Button } from "@/editor/ui/button";
import { Field, FieldDescription, FieldError, FieldLabel, FieldTitle } from "@/editor/ui/field";
import { Input } from "@/editor/ui/input";
import { Textarea } from "@/editor/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/editor/ui/toggle-group";

import type { Locale } from "../i18n/ui";
import { move } from "./gallery";
import type { Change } from "./gallery";
import type { PageFields, Problems, ProjectFields, SiteFields } from "./model";
import { states } from "./model";
import Photos from "./Photos";
import type { Activity } from "./Photos";
import { Section } from "./Section";

interface Props<T> {
  data: T;
  change: Change<T>;
  problems: Problems;
  onActivity: (activity: Activity) => void;
  disabled: boolean;
}

function Text({
  label,
  value,
  onChange,
  problem,
  hint,
  rows,
  ...input
}: {
  label: string;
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
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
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
        <div className="grid gap-5 xl:grid-cols-2">
          <Text label="Português" lang="pt-PT" rows={7} {...field("description_pt")} />
          <Text label="Inglês" lang="en" rows={7} {...field("description_en")} />
        </div>
      </Section>
    </>
  );
}

export function PageForm({
  data,
  change,
  problems,
  about,
  locale,
  ...photos
}: Props<PageFields> & { about: boolean; locale: Locale }) {
  const rows = data.paragraphs;
  const lang = locale === "en" ? "en" : "pt-PT";
  const set = (paragraphs: PageFields["paragraphs"]) => change({ paragraphs });
  return (
    <>
      <Section title="Texto">
        <div className="flex flex-col gap-6">
          <Text
            label="Título"
            lang={lang}
            value={data.title}
            problem={problems.title}
            onChange={(title) => change({ title })}
          />
          {rows.map((row, i) => (
            <div key={i} className="flex flex-col gap-2">
              <Text
                label={"Parágrafo " + (i + 1)}
                lang={lang}
                rows={4}
                value={row.text}
                problem={problems["paragraph-" + i]}
                onChange={(text) => set(rows.with(i, { text }))}
              />
              <div className="flex justify-end gap-1">
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={"Subir parágrafo " + (i + 1)}
                  disabled={!i}
                  onClick={() => set(move(rows, i, i - 1))}
                >
                  <ArrowUpIcon />
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={"Descer parágrafo " + (i + 1)}
                  disabled={i === rows.length - 1}
                  onClick={() => set(move(rows, i, i + 1))}
                >
                  <ArrowDownIcon />
                </Button>
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={"Retirar parágrafo " + (i + 1)}
                  disabled={rows.length === 1}
                  onClick={() => set(rows.toSpliced(i, 1))}
                >
                  <Trash2Icon />
                </Button>
              </div>
            </div>
          ))}
          <Button
            variant="outline"
            className="self-start"
            onClick={() => set([...rows, { text: "" }])}
          >
            <PlusIcon /> Adicionar parágrafo
          </Button>
          <FieldError>{problems.paragraphs}</FieldError>
        </div>
      </Section>
      {about && <Photos data={data} change={change} {...photos} />}
    </>
  );
}

export function SiteForm({
  data,
  change,
  problems,
  locale,
}: Pick<Props<SiteFields>, "data" | "change" | "problems"> & { locale: Locale }) {
  const lang = locale === "en" ? "en" : "pt-PT";
  const field = (key: "site_name" | "site_slogan" | "description") => ({
    lang,
    value: data[key],
    problem: problems[key],
    onChange: (value: string) => change({ [key]: value }),
  });
  return (
    <Section title="Identidade">
      <div className="flex flex-col gap-5">
        <Text label="Nome do site" {...field("site_name")} />
        <Text label="Slogan" {...field("site_slogan")} />
        <Text
          label="Texto da página inicial"
          rows={6}
          hint="Também aparece nos resultados dos motores de pesquisa."
          {...field("description")}
        />
      </div>
    </Section>
  );
}
