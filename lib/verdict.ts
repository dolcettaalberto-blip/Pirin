import type { CheckIn } from "./checkin";
import type { Reading } from "./health";
import type { Readiness } from "./readiness";

export type Verdict = Readiness;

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
  if (readiness.level === "unknown") return readiness;
  let { level, instruction } = readiness;
  const reasons = [...readiness.reasons];
  const off = (r: Reading | null) => r?.latest?.date === today && r.status === "concern";

  const hrvLow = off(hrv) || reasons.some((r) => r.startsWith("HRV"));
  const illness = hrvLow && off(breathing);
  if (illness && breathing?.latest && breathing.usual) {
    if (!reasons.some((r) => r.startsWith("HRV")) && hrv?.latest && hrv.usual)
      reasons.push(`HRV ${hrv.latest.value} (usual ${hrv.usual.low} to ${hrv.usual.high})`);
    reasons.push(`breathing ${breathing.latest.value} (usual ${breathing.usual.low} to ${breathing.usual.high})`);
  }

  const cough = checkIn?.tags.includes("cough") ?? false;
  const rough = checkIn?.feel === "rough";
  if (cough) reasons.push("cough logged");
  if (rough) reasons.push("feeling rough");

  if (level === "red") return { level, instruction, reasons };
  if (cough && rough) return { level: "red", instruction: "Easy 30m flat or rest", reasons };
  if (illness || rough || (cough && level === "amber")) {
    level = "amber";
    instruction = illness || cough ? "Easy only, no intensity" : "Cut 25%";
  }
  return { level, instruction, reasons };
}
