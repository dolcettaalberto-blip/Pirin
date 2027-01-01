import { NextResponse } from "next/server";
import { todayIso } from "@/lib/dates";
import { garminHistory } from "@/lib/garmin";
import { dispatchWorkflow, githubConfigured } from "@/lib/github";

/**
 * Fires the morning-briefing GitHub Action on demand (the "Generate briefing"
 * button on Today). The workflow itself does the intervals.icu + Claude call and
 * commits data/briefing.json — this route only requests that run and returns
 * immediately; the new briefing lands a minute or so later on refresh.
 */
export async function POST() {
  if (!githubConfigured()) {
    return NextResponse.json(
      { error: "GitHub writes are not configured (set GITHUB_TOKEN and GITHUB_REPO)." },
      { status: 503 }
    );
  }
  try {
    // The Action has no Garmin key, so hand it the overnight readings.
    const nights = (await garminHistory(todayIso(), 15_000, true)).slice(-31).map(({ date, hrv, rhr }) => ({ date, hrv, rhr }));
    await dispatchWorkflow("morning-briefing.yml", { overnight: JSON.stringify(nights) });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 502 });
  }
}
