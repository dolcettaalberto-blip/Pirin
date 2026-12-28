import { FACTORS, type Effect } from "@/lib/factors";

const READ: Record<Effect["verdict"], string> = {
  clear: "Clear effect",
  early: "Early sign, few nights",
  none: "No clear effect",
  few: "Needs 5 nights",
};

export function EffectsCard({ effects }: { effects: Effect[] }) {
  return (
    <section className="rounded-2xl bg-surface border border-[var(--hairline)] p-4">
      <h2 className="text-[13px] font-semibold">What moves your HRV</h2>
      <p className="text-[11px] text-muted">Next morning against your 28-day average. Sport and check-ins: last year. Bedtime: last 90 days.</p>
      <ul className="mt-2">
        {effects.map((e) => (
          <li key={e.key} className="flex items-center justify-between gap-3 border-t border-[var(--hairline)] py-2">
            <div>
              <p className="text-[13px]">{FACTORS[e.key].label}</p>
              <p className="text-[11px] text-muted">{FACTORS[e.key].hint}</p>
            </div>
            <div className="text-right shrink-0">
              <p className="text-[15px] font-semibold tabular">{e.hrv == null ? "–" : `${e.hrv > 0 ? "+" : ""}${e.hrv.toFixed(0)} ms`}</p>
              <p className="text-[11px] text-muted">{READ[e.verdict]} · {e.nights} {e.nights === 1 ? "night" : "nights"}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
