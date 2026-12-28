import type { Activity } from "./icu";
import type { Session } from "./schemas";
import type { Verdict } from "./verdict";
import { totalSeconds } from "./workout";

export type Adjusted = {
  /** What to do today; null means rest. */
  session: Session | null;
  /** Set when the plan was changed: what it replaced and why. */
  changed: { from: string; load: number; why: string } | null;
};

const EASY_SECS = 30 * 60;
const EASY_LOAD = 20;

/** A walk or a ride to work does not count as having trained. */
export function trainedToday(activities: Activity[]): boolean {
  return activities.some((a) => /run/i.test(a.type ?? "") || (a.icu_training_load ?? 0) >= 20);
}

/**
 * Applies a RED or illness verdict to today's session. The plan files are not
 * touched: this is worked out on each load, so correcting a check-in or syncing
 * the watch brings the planned session straight back.
 */
export function adjustSession(session: Session | null, verdict: Verdict, trained: boolean): Adjusted {
  const keep = { session, changed: null };
  if (!session || trained || session.type === "race" || verdict.plan === "keep") return keep;
  const changed = { from: session.title, load: session.estimatedLoad, why: verdict.reasons.join(", ") };
  if (verdict.plan === "rest") return { session: null, changed };
  if (session.type === "recovery" && totalSeconds(session.steps) <= EASY_SECS) return keep;
  return {
    changed,
    session: {
      date: session.date,
      type: "recovery",
      title: "Easy 30min or rest",
      terrain: "Flat",
      estimatedLoad: Math.min(EASY_LOAD, session.estimatedLoad),
      steps: [{ kind: "work", duration: "30m", target: "Z1, 120-135bpm" }],
      coachNotes: "EXECUTION: 30min flat at 120-135bpm. Resting instead is equally good.\nGYM: none.\nSTOP RULE: any symptom = stop and walk home.",
      icuWorkoutText: "- 30m 120-135bpm",
    },
  };
}
