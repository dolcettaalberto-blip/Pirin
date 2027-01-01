import "server-only";
import { addDays } from "./dates";
import { mergeHealth, type HealthDay } from "./health";

// Garmin Connect Personal API (official, read-only). Paths and field names
// follow github.com/garmin/connect-personal-api-python.
const base = () => process.env.GARMIN_PERSONAL_API_BASE_URL ?? "https://personal.connectapi.garmin.com";
const TOKEN_PATH = "/personalapitoken-service/personal-api/personal-api-key/token";

export type GarminNight = {
  date: string;
  bedtime: string | null;
  wakeTime: string | null;
  asleepSecs: number | null;
  deepSecs: number | null;
  lightSecs: number | null;
  remSecs: number | null;
  awakeSecs: number | null;
  awakeCount: number | null;
  respiration: number | null;
  sleepScore: number | null;
  hrvLastNight: number | null;
  hrvWeekly: number | null;
  hrvStatus: string | null;
};

type Json = Record<string, unknown>;

export function garminConfigured(): boolean {
  return Boolean(process.env.GARMIN_PERSONAL_API_KEY?.trim());
}

const TOKEN_TIMEOUT = 25_000;
const RETRY_AFTER = 60_000;
const EXPIRY_MARGIN = 5 * 60_000;

let cached: { token: string; expiresAt: number } | null = null;
let pending: Promise<string> | null = null;
let failure: { error: Error; at: number } | null = null;

async function exchangeKey(): Promise<string> {
  const started = Date.now();
  try {
    const res = await fetch(`${base()}${TOKEN_PATH}`, {
      method: "POST",
      headers: { Authorization: `ApiKey ${process.env.GARMIN_PERSONAL_API_KEY!.trim()}` },
      cache: "no-store",
      signal: AbortSignal.timeout(TOKEN_TIMEOUT),
    });
    if (!res.ok) throw new Error(`Garmin refused the API key (${res.status})`);
    const token = (await res.text()).trim(); // plain-text JWT, not JSON
    const { exp } = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
    cached = { token, expiresAt: exp * 1000 };
    failure = null;
    console.log(`Garmin token in ${Date.now() - started}ms, valid ${Math.round((exp * 1000 - Date.now()) / 60_000)}min`);
    return token;
  } catch (e) {
    const timedOut = e instanceof Error && e.name === "TimeoutError";
    const error = timedOut ? new Error("Garmin is not answering. Try again in a few minutes.") : (e as Error);
    failure = { error, at: Date.now() };
    console.error(`Garmin token failed after ${Date.now() - started}ms:`, e);
    throw error;
  }
}

/** One exchange at a time, and a pause after a failure, so a slow Garmin is never hammered. */
function bearer(force = false): Promise<string> {
  if (!force && cached && cached.expiresAt - Date.now() > EXPIRY_MARGIN) return Promise.resolve(cached.token);
  if (pending) return pending;
  if (failure && Date.now() - failure.at < RETRY_AFTER) return Promise.reject(failure.error);
  pending = exchangeKey().finally(() => { pending = null; });
  return pending;
}

async function garminGet(path: string, fresh: boolean): Promise<unknown> {
  const call = async (token: string) =>
    fetch(`${base()}${path}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      signal: AbortSignal.timeout(8000),
      ...(fresh ? { cache: "no-store" as const } : { next: { revalidate: 900, tags: ["icu"] } }),
    });
  let res = await call(await bearer());
  if (res.status === 401) res = await call(await bearer(true));
  if (!res.ok) throw new Error(`Garmin request failed (${res.status})`);
  const body = await res.text();
  return body ? JSON.parse(body) : null;
}

const num = (v: unknown) => (typeof v === "number" ? v : null);
const str = (v: unknown) => (typeof v === "string" ? v : null);

/** "Local" timestamps arrive as epoch ms already shifted to wall-clock time, or as an ISO string. */
function clock(v: unknown): string | null {
  if (typeof v === "number") return new Date(v).toISOString().slice(11, 16);
  if (typeof v === "string" && v.length >= 16) return v.slice(11, 16);
  return null;
}

export async function getGarminRaw(date: string, fresh = false): Promise<{ sleep: Json | null; hrv: Json | null }> {
  const [sleep, hrv] = await Promise.all([
    garminGet(`/sleep-service/sleep/dailySleep?date=${date}`, fresh),
    garminGet(`/hrv-service/hrv/${date}`, fresh),
  ]);
  return { sleep: sleep as Json | null, hrv: hrv as Json | null };
}

export function toNight(date: string, raw: { sleep: Json | null; hrv: Json | null }): GarminNight {
  // The Personal API returns the sleep object flat; only the older web API wraps it.
  const s = (raw.sleep?.dailySleepDTO ?? raw.sleep ?? {}) as Json;
  const h = (raw.hrv?.hrvSummary ?? raw.hrv ?? {}) as Json;
  const scores = s.sleepScores as { overall?: { value?: unknown } } | undefined;
  return {
    date,
    bedtime: clock(s.sleepStartTimestampLocal),
    wakeTime: clock(s.sleepEndTimestampLocal),
    asleepSecs: num(s.sleepTimeSeconds),
    deepSecs: num(s.deepSleepSeconds),
    lightSecs: num(s.lightSleepSeconds),
    remSecs: num(s.remSleepSeconds),
    awakeSecs: num(s.awakeSleepSeconds),
    awakeCount: num(s.awakeCount),
    respiration: num(s.averageRespirationValue),
    sleepScore: num(scores?.overall?.value),
    hrvLastNight: num(h.lastNightAvg),
    hrvWeekly: num(h.weeklyAvg),
    hrvStatus: str(h.status),
  };
}

/** Endpoints disagree on whether a range comes back as a bare list or wrapped in an object. */
function rows(v: unknown): Json[] {
  if (Array.isArray(v)) return v as Json[];
  const list = v && typeof v === "object" ? Object.values(v).find(Array.isArray) : null;
  return (list as Json[] | undefined) ?? [];
}

let lastGood: { today: string; days: HealthDay[] } | null = null;

/** Health history that survives a Garmin outage by reusing today's last complete read. */
export async function getHealthDays(today: string, days: number, fresh = false): Promise<{ days: HealthDay[]; missing: string[] }> {
  const saved = () => (lastGood?.today === today && lastGood.days.length === days ? { days: lastGood.days, missing: [] } : null);
  try {
    const result = await readHealthDays(today, days, fresh);
    if (result.missing.length === 0) lastGood = { today, days: result.days };
    else return saved() ?? result;
    return result;
  } catch (e) {
    const reuse = saved();
    if (reuse) return reuse;
    throw e;
  }
}

export const OVERNIGHT_DAYS = 90;

/** Never holds the caller up: a slow read carries on in the background and is ready for the next load. */
export async function garminHistory(today: string, waitMs = 6_000, fresh = false): Promise<HealthDay[]> {
  if (!garminConfigured()) return [];
  const read = getHealthDays(today, OVERNIGHT_DAYS, fresh).then((r) => r.days).catch((e) => (console.error(e), [] as HealthDay[]));
  const giveUp = new Promise<HealthDay[]>((resolve) => setTimeout(() => resolve([]), waitMs));
  return Promise.race([read, giveUp]);
}

/** Daily health history. Sleep and HRV are read in 28-day windows because Garmin caps their range. */
async function readHealthDays(today: string, days: number, fresh: boolean): Promise<{ days: HealthDay[]; missing: string[] }> {
  const oldest = addDays(today, 1 - days);
  const windows: [string, string][] = [];
  for (let from = oldest; from <= today; from = addDays(from, 28)) {
    const to = addDays(from, 27);
    windows.push([from, to < today ? to : today]);
  }
  const inWindows = async (path: (from: string, to: string) => string) =>
    (await Promise.all(windows.map(([f, t]) => garminGet(path(f, t), fresh)))).flatMap(rows);

  await bearer(); // one token exchange before the parallel reads
  const sources = await Promise.allSettled([
    inWindows((f, t) => `/sleep-service/sleep/dailySleepSummariesByDate?startDate=${f}&endDate=${t}`),
    inWindows((f, t) => `/hrv-service/hrv/daily/${f}/${t}`),
    garminGet(`/usersummary-service/v2/dailysummaries?startDate=${oldest}&endDate=${today}`, fresh).then(rows),
  ]);
  const names = ["sleep", "HRV", "daily summaries"];
  const missing = sources.flatMap((s, i) => {
    if (s.status === "fulfilled") return [];
    console.error(`Garmin ${names[i]}:`, s.reason);
    return [names[i]];
  });
  const [sleep, hrv, summaries] = sources.map((s) => (s.status === "fulfilled" ? s.value : []));
  return { days: mergeHealth({ oldest, today, sleep, hrv, summaries }), missing };
}
