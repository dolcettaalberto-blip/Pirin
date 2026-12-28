"use client";

import { useActionState } from "react";
import { saveBlood } from "@/app/health-actions";
import { MARKERS, type BloodResult } from "@/lib/checkin";
import { formatShort } from "@/lib/dates";

const field = "w-full rounded-xl bg-surface-2 border border-[var(--hairline)] px-3 py-2.5 text-[16px]";

export function BloodTests({ results, today }: { results: BloodResult[]; today: string }) {
  const [state, action, pending] = useActionState(saveBlood, null);
  const markers = MARKERS.map((m) => ({ ...m, rows: results.filter((r) => r.marker === m.name) })).filter((m) => m.rows.length);
  return (
    <section className="rounded-2xl bg-surface border border-[var(--hairline)] p-4">
      <h2 className="text-[13px] font-semibold">Blood tests</h2>
      <p className="text-[11px] text-muted">Compare each result with the range printed by your lab.</p>
      {markers.map((m) => (
        <div key={m.name} className="mt-3 pt-3 border-t border-[var(--hairline)]">
          <h3 className="text-[13px]">{m.name} <span className="text-muted">{m.unit}</span></h3>
          <ul>
            {[...m.rows].reverse().map((r) => (
              <li key={r.date} className="flex items-center justify-between text-[13px]">
                <span className="text-ink-2">{formatShort(r.date)} {r.date.slice(0, 4)}</span>
                <form action={action} className="flex items-center gap-3">
                  <span className="font-semibold tabular">{r.value}</span>
                  <input type="hidden" name="marker" value={r.marker} />
                  <input type="hidden" name="date" value={r.date} />
                  <button name="remove" value="1" disabled={pending} aria-label={`Remove ${m.name} ${r.date}`} className="text-muted py-1.5">Remove</button>
                </form>
              </li>
            ))}
          </ul>
        </div>
      ))}
      <form action={action} className="grid grid-cols-2 gap-2 mt-4">
        <select name="marker" aria-label="Marker" className={`${field} col-span-2`}>
          {MARKERS.map((m) => <option key={m.name} value={m.name}>{m.name} ({m.unit})</option>)}
        </select>
        <input name="value" inputMode="decimal" placeholder="Value" aria-label="Value" required className={field} />
        <input name="date" type="date" aria-label="Test date" defaultValue={today} max={today} required className={field} />
        <button disabled={pending} className="col-span-2 rounded-xl bg-surface-2 py-2.5 text-[13px] font-semibold disabled:opacity-60">
          {pending ? "Saving…" : "Add result"}
        </button>
      </form>
      {!pending && state && <p role="status" className="text-[12px] text-ink-2 mt-2">{state.message}</p>}
    </section>
  );
}
