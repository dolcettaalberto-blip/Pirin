import "server-only";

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

let cached: { token: string; expiresAt: number } | null = null;

async function bearer(force = false): Promise<string> {
  if (!force && cached && cached.expiresAt - Date.now() > 3600_000) return cached.token;
  const res = await fetch(`${base()}${TOKEN_PATH}`, {
    method: "POST",
    headers: { Authorization: `ApiKey ${process.env.GARMIN_PERSONAL_API_KEY!.trim()}` },
    cache: "no-store",
    signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) throw new Error(`Garmin refused the API key (${res.status})`);
  const token = (await res.text()).trim(); // plain-text JWT, not JSON
  const { exp } = JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString("utf8"));
  cached = { token, expiresAt: exp * 1000 };
  return token;
}

async function garminGet(path: string, fresh: boolean): Promise<Json | null> {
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
  return body ? (JSON.parse(body) as Json) : null;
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
  return { sleep, hrv };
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
