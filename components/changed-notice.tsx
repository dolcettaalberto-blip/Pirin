import type { Adjusted } from "@/lib/adjust";

export function ChangedNotice({ changed }: { changed: NonNullable<Adjusted["changed"]> }) {
  return (
    <section className="rounded-2xl bg-surface border border-warn p-4">
      <h2 className="font-semibold">Today&apos;s session was changed</h2>
      <p className="text-[13px] text-ink-2 mt-1">Planned: {changed.from}, load {changed.load}.</p>
      <p className="text-[13px] text-ink-2 mt-0.5">Why: {changed.why}.</p>
      <p className="text-[12px] text-muted mt-1">If your check-in is wrong, edit it and the plan comes back.</p>
    </section>
  );
}
