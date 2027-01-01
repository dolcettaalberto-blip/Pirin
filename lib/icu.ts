import "server-only";
import type { TimedActivity } from "./factors";
import { bpmToLthrText } from "./workout";

const BASE = "https://intervals.icu/api/v1";

/** Cache tag on every intervals.icu read, so Sync can force fresh data. */
export const ICU_CACHE_TAG = "icu";

/** Without a limit, a stalled intervals.icu hangs the whole page. */
const TIMEOUT = 8_000;

export type Wellness = {
  id: string; // ISO date
  ctl: number | null;
  atl: number | null;
  hrv: number | null;
  restingHR: number | null;
  sleepSecs: number | null;
  sleepScore: number | null;
  readiness: number | null;
  weight?: number | null;
  vo2max?: number | null;
  comments?: string | null;
};

export type Activity = {
  id: string;
  start_date_local: string;
  name: string | null;
  type: string | null;
  icu_training_load: number | null;
  distance: number | null;
  total_elevation_gain: number | null;
  moving_time: number | null;
  elapsed_time?: number | null;
  average_heartrate: number | null;
  max_heartrate: number | null;
  icu_rpe: number | null;
};

function credentials(): { key: string; athleteId: string } | null {
  const key = process.env.ICU_API_KEY;
  const athleteId = process.env.ICU_ATHLETE_ID;
  if (!key || !athleteId) return null;
  return { key, athleteId };
}

export function icuConfigured(): boolean {
  return credentials() !== null;
}

async function icuGet<T>(path: string, fresh = false): Promise<T | null> {
  const creds = credentials();
  if (!creds) return null;
  try {
    const res = await fetch(`${BASE}/athlete/${creds.athleteId}${path}`, {
      headers: {
        Authorization: "Basic " + Buffer.from(`API_KEY:${creds.key}`).toString("base64"),
      },
      signal: AbortSignal.timeout(TIMEOUT),
      // Page reads are cached for an hour and tagged so Sync can expire them.
      // Agent reads (MCP) bypass the cache: an agent asking a question now wants
      // the current answer, not one from up to an hour ago.
      ...(fresh ? { cache: "no-store" as const } : { next: { revalidate: 3600, tags: [ICU_CACHE_TAG] } }),
    });
    if (!res.ok) {
      console.error(`intervals.icu GET ${path} failed: ${res.status} ${await res.text()}`);
      return null;
    }
    return (await res.json()) as T;
  } catch (e) {
    console.error(`intervals.icu GET ${path} failed:`, e);
    return null;
  }
}

/** A write that got no answer may still have gone through, so the message says to check. */
async function icuWrite(url: string, init: RequestInit): Promise<Response | null> {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT) });
  } catch (e) {
    console.error(`intervals.icu ${init.method} failed:`, e);
    return null;
  }
}
const NO_ANSWER = "intervals.icu did not answer. Check there before trying again.";

export async function getWellness(oldest: string, newest: string, fresh = false): Promise<Wellness[] | null> {
  return icuGet<Wellness[]>(`/wellness?oldest=${oldest}&newest=${newest}`, fresh);
}

export async function getActivities(oldest: string, newest: string, fresh = false): Promise<Activity[] | null> {
  return icuGet<Activity[]>(`/activities?oldest=${oldest}&newest=${newest}`, fresh);
}

/** Only what is needed to know when each session ended: a full year is too big to cache whole. */
export async function getActivityTimes(oldest: string, newest: string): Promise<TimedActivity[] | null> {
  const fields = "id,type,start_date_local,elapsed_time,moving_time,icu_training_load";
  return icuGet<TimedActivity[]>(`/activities?oldest=${oldest}&newest=${newest}&fields=${fields}`);
}

/** Fallback if sport settings can't be read (revised 12 Sep 2026). */
const DEFAULT_RUN_LTHR = 175;

async function runLthr(): Promise<number> {
  const s = await icuGet<{ types: string[]; lthr: number | null }[]>("/sport-settings", true);
  return s?.find((x) => x.types.includes("Run"))?.lthr ?? DEFAULT_RUN_LTHR;
}

/**
 * Create a WORKOUT calendar event on
 * intervals.icu (which syncs to Garmin Connect as a structured workout).
 * `description` is intervals.icu native workout step syntax.
 */
export async function createWorkoutEvent(args: {
  date: string;
  name: string;
  description: string;
}): Promise<{ ok: true; id: number } | { ok: false; error: string }> {
  const creds = credentials();
  if (!creds) return { ok: false, error: "intervals.icu not configured (ICU_API_KEY / ICU_ATHLETE_ID)" };
  const res = await icuWrite(`${BASE}/athlete/${creds.athleteId}/events`, {
    method: "POST",
    headers: {
      Authorization: "Basic " + Buffer.from(`API_KEY:${creds.key}`).toString("base64"),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      category: "WORKOUT",
      type: "Run",
      start_date_local: `${args.date}T00:00:00`,
      name: args.name,
      description: bpmToLthrText(args.description, await runLthr()),
    }),
    cache: "no-store",
  });
  if (!res) return { ok: false, error: NO_ANSWER };
  if (!res.ok) {
    const text = await res.text();
    console.error(`intervals.icu POST /events failed: ${res.status} ${text}`);
    return { ok: false, error: `intervals.icu returned ${res.status}` };
  }
  const json = (await res.json()) as { id: number };
  return { ok: true, id: json.id };
}

/**
 * Rewrite the comment on one wellness day. Only that field is sent, so synced
 * values stay untouched, and a failed read aborts rather than losing text.
 */
export async function editWellnessComment(
  date: string,
  edit: (comments: string | null) => string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const creds = credentials();
  if (!creds) return { ok: false, error: "intervals.icu is not connected" };
  const day = await icuGet<Wellness>(`/wellness/${date}`, true);
  if (!day) return { ok: false, error: "Could not read intervals.icu. Nothing was saved." };
  const res = await icuWrite(`${BASE}/athlete/${creds.athleteId}/wellness/${date}`, {
    method: "PUT",
    headers: {
      Authorization: "Basic " + Buffer.from(`API_KEY:${creds.key}`).toString("base64"),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ comments: edit(day.comments ?? null) }),
    cache: "no-store",
  });
  if (!res) return { ok: false, error: NO_ANSWER };
  if (!res.ok) {
    console.error(`intervals.icu PUT /wellness failed: ${res.status} ${await res.text()}`);
    return { ok: false, error: `intervals.icu refused the update (${res.status})` };
  }
  return { ok: true };
}
