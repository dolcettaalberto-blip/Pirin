import type { Review } from "@/lib/review";

export function WeeklyReview({ review }: { review: Review }) {
  return (
    <section className="rounded-2xl bg-surface border border-[var(--hairline)] p-4">
      <h2 className="text-[11px] uppercase tracking-wide text-muted font-semibold">Last 7 days</h2>
      <p className="font-semibold leading-snug mt-1">{review.cause}</p>
      <p className="text-[13px] text-ink-2 mt-1">{review.action}</p>
      <table className="w-full text-[13px] tabular text-right mt-3">
        <thead className="text-[11px] text-muted">
          <tr>
            <th className="text-left font-medium">Average</th>
            <th className="font-medium">This week</th>
            <th className="font-medium">Week before</th>
            <th className="font-medium">Days off</th>
          </tr>
        </thead>
        <tbody>
          {review.changes.map((c) => (
            <tr key={c.label} className="border-t border-[var(--hairline)]">
              <th scope="row" className="text-left font-normal text-ink-2 py-1.5">{c.label}{c.label === "Training load" && " (total)"}</th>
              <td className="font-semibold">{c.now.toFixed(c.decimals)}</td>
              <td className="text-ink-2">{c.before?.toFixed(c.decimals) ?? "–"}</td>
              <td className="text-ink-2">{c.label === "Training load" ? "" : c.off}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-[12px] text-muted mt-2">
        {review.logged.length ? `Logged: ${review.logged.join(", ")}. ` : "No check-ins with notes this week. "}
        Days off are days outside your usual range.
      </p>
    </section>
  );
}
