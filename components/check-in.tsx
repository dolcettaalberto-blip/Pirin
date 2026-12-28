"use client";

import { useActionState, useState } from "react";
import { saveCheckIn } from "@/app/health-actions";
import { FEELS, TAGS, type CheckIn } from "@/lib/checkin";

const LABELS: Record<string, string> = {
  fever: "Fever", cough: "Cough or cold", alcohol: "Alcohol", travel: "Travel", "late meal": "Late meal", "late night": "Late night",
  good: "Good", ok: "OK", rough: "Rough",
};

export function CheckInCard({ current }: { current: CheckIn | null }) {
  const [state, action, pending] = useActionState(saveCheckIn, null);
  const [editing, setEditing] = useState(false);
  const done = current && !editing;
  return (
    <section className="rounded-2xl bg-surface border border-[var(--hairline)] p-4">
      <h2 className="text-[11px] uppercase tracking-wide text-muted font-semibold">Check-in</h2>
      {done ? (
        <div className="flex items-center justify-between gap-3 mt-1">
          <p className="text-[14px]">
            {[`Feeling ${LABELS[current.feel].toLowerCase()}`, ...current.tags.map((t) => LABELS[t])].join(" · ")}
          </p>
          <button type="button" onClick={() => setEditing(true)} className="shrink-0 rounded-xl bg-surface-2 px-4 py-2.5 text-[13px] font-semibold">Edit</button>
        </div>
      ) : (
        <form action={action} onSubmit={() => setEditing(false)}>
          <p className="text-[13px] text-ink-2 mt-1">Anything since yesterday?</p>
          <div className="flex flex-wrap gap-2 mt-2">
            {TAGS.map((t) => (
              <label key={t} className="cursor-pointer">
                <input type="checkbox" name="tag" value={t} defaultChecked={current?.tags.includes(t)} className="peer sr-only" />
                <span className="block rounded-full border border-[var(--hairline)] px-3.5 py-2 text-[13px] text-ink-2 peer-checked:bg-accent peer-checked:text-white peer-focus-visible:outline-2 peer-focus-visible:outline-accent">
                  {LABELS[t]}
                </span>
              </label>
            ))}
          </div>
          <p className="text-[13px] text-ink-2 mt-3">How do you feel? This saves it.</p>
          <div className="grid grid-cols-3 gap-2 mt-2">
            {FEELS.map((f) => (
              <button key={f} type="submit" name="feel" value={f} disabled={pending} className="rounded-xl bg-surface-2 py-2.5 text-[13px] font-semibold disabled:opacity-60">
                {LABELS[f]}
              </button>
            ))}
          </div>
        </form>
      )}
      {pending && <p className="text-[12px] text-muted mt-2">Saving…</p>}
      {!pending && state && !state.ok && <p role="alert" className="text-[12px] text-ink-2 mt-2">{state.message}</p>}
    </section>
  );
}
