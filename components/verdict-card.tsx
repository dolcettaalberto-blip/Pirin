import Link from "next/link";
import type { ReactNode } from "react";
import type { Verdict } from "@/lib/verdict";

const LEVELS: Record<Verdict["level"], { style: string; label: string }> = {
  green: { style: "bg-good text-white", label: "GREEN" },
  amber: { style: "bg-warn text-black", label: "AMBER" },
  red: { style: "bg-critical text-white", label: "RED" },
  unknown: { style: "bg-surface-2 text-muted", label: "–" },
};

export function VerdictCard({ verdict, metrics, lastNight, warning, children }: { lastNight: string[]; warning: string | null; verdict: Verdict; metrics: { label: string; value: string }[]; children: ReactNode }) {
  const level = LEVELS[verdict.level];
  return (
    <section className="rounded-2xl bg-surface border border-[var(--hairline)] p-4">
      <div className="flex items-center gap-3">
        <span className={`${level.style} rounded-xl px-4 py-2.5 text-xl font-bold tracking-wide`}>{level.label}</span>
        <div className="min-w-0">
          <p className="font-semibold leading-tight">{verdict.instruction}</p>
          {verdict.reasons.length > 0 && <p className="text-[12px] text-ink-2 leading-snug mt-0.5">{verdict.reasons.join(" · ")}</p>}
        </div>
      </div>
      <div className="grid grid-cols-3 gap-y-3 gap-x-2 mt-4 pt-3 border-t border-[var(--hairline)]">
        {metrics.map((m) => (
          <div key={m.label} className="flex flex-col items-center">
            <span className="text-xl font-semibold tabular">{m.value}</span>
            <span className="text-[11px] uppercase tracking-wide text-muted">{m.label}</span>
          </div>
        ))}
      </div>
      {lastNight.length > 0 && <p className="mt-3 text-[13px] text-ink-2">Before last night: {lastNight.join(", ")}</p>}
      {warning && <p role="status" className="mt-3 rounded-xl border border-warn px-3 py-2 text-[13px]">{warning}</p>}
      <Link href="/health" className="block mt-3 text-[13px] text-accent">See trends</Link>
      <div className="mt-3 pt-3 border-t border-[var(--hairline)]">{children}</div>
    </section>
  );
}
