import type { CheckIn, Tag } from "./checkin";
import type { Reading } from "./health";
import type { Readiness } from "./readiness";

/** `plan` says what the verdict does to today's session. */
export type Verdict = Readiness & { plan: "keep" | "easy" | "rest" };

/**
 * The one call on the Today tab: the readiness rule, plus breathing and the
 * check-in. These can only make the call more cautious, never less.
 * Breathing counts only together with a low HRV, because Garmin reports it in
 * whole breaths and one step is enough to leave the usual range.
 */
export function computeVerdict(args: {
  readiness: Readiness;
  today: string;
  hrv: Reading | null;
  breathing: Reading | null;
  checkIn: CheckIn | null;
}): Verdict {
  const { readiness, today, hrv, breathing, checkIn } = args;
  const reasons = [...readiness.reasons];
  const has = (tag: Tag) => checkIn?.tags.includes(tag) ?? false;
  const rough = checkIn?.feel === "rough";

  // Fever, or a cough with feeling rough, is a stop whatever the numbers say.
  if (has("fever") || (has("cough") && rough)) {
    if (has("fever")) reasons.push("fever logged");
    if (has("cough")) reasons.push("cough logged");
    if (rough) reasons.push("feeling rough");
    return { level: "red", instruction: "Rest today", reasons, plan: "rest" };
  }
  if (readiness.level === "unknown") return { ...readiness, plan: "keep" };

  const off = (r: Reading | null) => r?.latest?.date === today && r.status === "concern";
  const hrvLow = off(hrv) || reasons.some((r) => r.startsWith("HRV"));
  const illness = hrvLow && off(breathing);
  if (illness && breathing?.latest && breathing.usual) {
    if (!reasons.some((r) => r.startsWith("HRV")) && hrv?.latest && hrv.usual)
      reasons.push(`HRV ${hrv.latest.value} (usual ${hrv.usual.low} to ${hrv.usual.high})`);
    reasons.push(`breathing ${breathing.latest.value} (usual ${breathing.usual.low} to ${breathing.usual.high})`);
  }
  if (has("cough")) reasons.push("cough logged");
  if (rough) reasons.push("feeling rough");

  if (readiness.level === "red") return { ...readiness, reasons, plan: "easy" };
  if (illness || (has("cough") && readiness.level === "amber"))
    return { level: "amber", instruction: "Easy only, no intensity", reasons, plan: "easy" };
  if (rough) return { level: "amber", instruction: "Cut 25%", reasons, plan: "keep" };
  return { ...readiness, reasons, plan: "keep" };
}
