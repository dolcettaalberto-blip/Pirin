// Check-ins and blood tests live as tagged lines in the intervals.icu wellness
// comment for the day, so saving one needs no database and no redeploy.
// Lines without a tag belong to the athlete and are always kept.

export const TAGS = ["fever", "cough", "alcohol", "travel", "late meal", "late night"] as const;
export type Tag = (typeof TAGS)[number];
export const FEELS = ["good", "ok", "rough"] as const;
export type Feel = (typeof FEELS)[number];
export type CheckIn = { tags: Tag[]; feel: Feel };

export const MARKERS = [
  { name: "Ferritin", unit: "ng/mL" },
  { name: "Haemoglobin", unit: "g/dL" },
  { name: "Vitamin D", unit: "ng/mL" },
  { name: "Vitamin B12", unit: "pg/mL" },
  { name: "LDL", unit: "mg/dL" },
  { name: "HDL", unit: "mg/dL" },
  { name: "Triglycerides", unit: "mg/dL" },
  { name: "Glucose", unit: "mg/dL" },
  { name: "HbA1c", unit: "mmol/mol" },
  { name: "CRP", unit: "mg/L" },
  { name: "TSH", unit: "mIU/L" },
] as const;
export type BloodResult = { date: string; marker: string; value: number; unit: string };

const CHECK = "[check-in]";
const BLOOD = "[blood]";
const lines = (comments: string | null | undefined) => (comments ?? "").split("\n");
const join = (kept: string[], added: string[]) => [...kept.filter((l) => l.trim()), ...added].join("\n");

export function parseCheckIn(comments: string | null | undefined): CheckIn | null {
  const line = lines(comments).find((l) => l.startsWith(CHECK));
  if (!line) return null;
  const [feel, tags = ""] = line.slice(CHECK.length).split(";").map((s) => s.trim());
  if (!FEELS.includes(feel as Feel)) return null;
  return { feel: feel as Feel, tags: TAGS.filter((t) => tags.split(",").map((s) => s.trim()).includes(t)) };
}

export function withCheckIn(comments: string | null | undefined, c: CheckIn): string {
  const line = `${CHECK} ${c.feel}${c.tags.length ? `; ${c.tags.join(", ")}` : ""}`;
  return join(lines(comments).filter((l) => !l.startsWith(CHECK)), [line]);
}

const isMarker = (line: string, marker: string) => line.startsWith(`${BLOOD} ${marker}:`);

export function parseBlood(date: string, comments: string | null | undefined): BloodResult[] {
  return lines(comments).flatMap((line) => {
    const m = MARKERS.find((x) => isMarker(line, x.name));
    const value = m ? parseFloat(line.slice(`${BLOOD} ${m.name}:`.length)) : NaN;
    return m && Number.isFinite(value) ? [{ date, marker: m.name, value, unit: m.unit }] : [];
  });
}

/** Sets a marker for the day; a null value removes it. */
export function withBlood(comments: string | null | undefined, marker: string, value: number | null): string {
  const unit = MARKERS.find((m) => m.name === marker)?.unit;
  if (!unit) throw new Error(`Unknown marker ${marker}`);
  const kept = lines(comments).filter((l) => !isMarker(l, marker));
  return join(kept, value == null ? [] : [`${BLOOD} ${marker}: ${value} ${unit}`]);
}
