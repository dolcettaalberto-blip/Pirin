// intervals.icu stores the post-session "how did it go" rating as a bare
// integer 1-5 with no label in the API, and LOW IS GOOD: 1 = Strong.
//
// Handing that raw number to a model alongside a mapping rule written in prose
// is not safe — it inverted it in production (the 2026-12-06 briefing read
// "feel 1 (Weak)" on a session Alberto felt strong on, and built a fatigue
// narrative on top). So the label is resolved HERE, in code, and the bare
// number never reaches the prompt on its own.
export const FEEL_LABELS = {
  1: "Strong",
  2: "Good",
  3: "Normal",
  4: "Poor",
  5: "Weak",
};

/** "Strong (feel 1 of 5, 1=best/strongest, 5=worst/weakest)" — or null if unrated. */
export function describeFeel(feel) {
  if (feel == null) return null;
  const label = FEEL_LABELS[feel];
  if (!label) return `Unknown feel value ${feel}`;
  return `${label} (feel ${feel} of 5, 1=best/strongest, 5=worst/weakest)`;
}

/**
 * Replace the raw numeric `feel` on each activity with its resolved label, so
 * anything downstream (raw JSON dumps, slimmed projections) carries the word
 * rather than a number that has to be interpreted.
 */
export function withFeelLabels(activities) {
  if (!Array.isArray(activities)) return activities;
  return activities.map((a) => {
    if (a == null || typeof a !== "object" || a.feel == null) return a;
    return { ...a, feel: describeFeel(a.feel) };
  });
}
