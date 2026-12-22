/** A labelled part of a form, with its explanation beside it on wide screens. */
export function Section({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="grid gap-x-12 gap-y-5 border-t py-10 lg:grid-cols-[14rem_minmax(0,1fr)]">
      <div>
        <h2 className="text-xl tracking-tight">{title}</h2>
        {hint && <p className="mt-2 text-sm text-pretty text-muted-foreground">{hint}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}
