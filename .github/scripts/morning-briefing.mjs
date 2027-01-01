#!/usr/bin/env node
// Fetches intervals.icu wellness/activities, reads the repo's plan/session
// context, asks Claude for a coach-style morning briefing, and writes
// data/briefing.json. Runs on GitHub Actions (see ../workflows/morning-briefing.yml),
// deliberately outside any Anthropic-hosted session so it isn't subject to
// Cowork's cloud network/push restrictions.

import fs from "node:fs";
import { withFeelLabels } from "./feel.mjs";
import { applyOvernight } from "./overnight.mjs";

const ICU_API_KEY = process.env.ICU_API_KEY;
const ICU_ATHLETE_ID = process.env.ICU_ATHLETE_ID || "i434859";
const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY;

if (!ICU_API_KEY) throw new Error("ICU_API_KEY secret is not set");
if (!ANTHROPIC_API_KEY) throw new Error("ANTHROPIC_API_KEY secret is not set");

function todayIso() {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Rome",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return fmt.format(new Date());
}

function addDaysIso(iso, days) {
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

async function icuGet(path) {
  const auth = Buffer.from(`API_KEY:${ICU_API_KEY}`).toString("base64");
  const res = await fetch(`https://intervals.icu${path}`, {
    headers: { Authorization: `Basic ${auth}` },
  });
  if (!res.ok) throw new Error(`intervals.icu ${path} -> ${res.status} ${await res.text()}`);
  return res.json();
}

function readJsonIfExists(path) {
  try {
    return JSON.parse(fs.readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

const SYSTEM_PROMPT = `You are Alberto's trail-running coach, writing a short morning briefing for the Pirin Tracker dashboard.

Protocol you apply:
- Readiness: GREEN = HRV >= 48 AND RHR <= 50 AND sleep > 6h. AMBER = HRV low-40s, overnight HRV drop >10, RHR >= baseline+4, or sleep <5.5h. RED = HRV <40 with elevated RHR and poor sleep. Amber overrides green.
- Load: the only load guardrail is CTL ramp <= 6/wk, bent for the week after a recovery week (measured from pre-recovery CTL).
- Altitude (roughly >=1950m): resting-HR elevation there is noise, not a fatigue signal; HRV is the more meaningful marker at altitude.
- Load-model discrepancy: intervals.icu's load undercounts short high-intensity intervals by roughly 20-25%, and treadmill incline sessions similarly. For those session types, RPE and reps completed are more reliable quality signals than the raw load number.
- Feel: the "feel" field in the data below is already resolved to words ("Strong", "Good", "Normal", "Poor", "Weak"). Use that word as given and never re-derive it from a number — LOW numbers are GOOD on intervals.icu, so feel 1 is the STRONGEST rating, not the weakest. A strong feel on a big session is a positive signal; do not report it as fatigue. Do not assume a treadmill unless the activity says so.
- Grey-zone drift: watch for incremental load-creep across consecutive days, or a pattern of underdelivering prescribed hard sessions while overdelivering easy/mountain days. Name this explicitly if the recent changelog or wellness trend shows it.
- Wellness "comments" may hold a line like "[check-in] good; alcohol": Alberto's own report for that day. Use it to explain the numbers. A fever means rest. In his data, hard sport (load 50+) ending after 21:00 tends to lower next-morning HRV, while easy late sport does not: check yesterday's session times before blaming training load.
- Session-review mode: if "Activities completed today" below is non-empty, Alberto has already trained today, so this is a post-session review, not a pre-session gate-check. Lead the headline and summary with how the session actually went against what was prescribed for today: pace/HR bands hit vs target, cadence, reps/intervals completed vs prescribed, RPE, and any pain reported. Only close with a brief forward-looking note (tomorrow, or what this means for the rest of the week) — do not open with a generic readiness verdict when there's an actual session to grade. If "Activities completed today" is empty, use the normal pre-session readiness framing instead.
- Wide-picture first: the briefing is about the whole training block, not just today's card. Before commenting on today, compare the last 10 days of prescribed sessions against what was actually done (the "Planned vs done" table). Name anything missed, shortened or swapped (especially the long run / weekend mountain day, key intervals) and say what it implies for today, the rest of the week, CTL ramp vs plan, and whether today's prescription should still stand as written. Missed key work is not made up by stacking it onto tired legs; say whether to keep, soften or move today's session. Also look ahead at the next 3-4 days (long run, big D+ days) so today is judged in that context.
- You NEVER change the plan yourself. If a change looks warranted, put it in suggestedChange as a proposal for Alberto to confirm separately — never assert it as already decided.
- Tone: direct and concise, like a coach relaying a call, not a wellness app. Lead with the verdict. Ground every claim in the actual numbers you were given below — never invent a figure.

Call the write_briefing tool with today's briefing. Do not write any other text.`;

const BRIEFING_TOOL = {
  name: "write_briefing",
  description: "Write today's coaching briefing for the Pirin Tracker dashboard.",
  input_schema: {
    type: "object",
    properties: {
      headline: { type: "string", description: "One line, e.g. 'AMBER — cut tempo to 4 reps'" },
      summary: { type: "string", description: "At most 60 words in 2-4 short sentences: what matters from the last days, then what it means for today. No em dashes or arrows." },
      flags: {
        type: "array",
        items: { type: "string" },
        description: "0-3 short notes on nuance beyond the mechanical rule; omit entirely if none",
      },
      suggestedChange: {
        type: "string",
        description: "A concrete proposal for Alberto to confirm separately, or empty string if none",
      },
    },
    required: ["headline", "summary"],
  },
};

async function main() {
  const today = todayIso();
  const since = addDaysIso(today, -30);

  const [rawWellness, rawActivities] = await Promise.all([
    icuGet(`/api/v1/athlete/${ICU_ATHLETE_ID}/wellness?oldest=${since}&newest=${today}`),
    icuGet(`/api/v1/athlete/${ICU_ATHLETE_ID}/activities?oldest=${since}&newest=${today}`),
  ]);
  const wellness = applyOvernight(rawWellness, process.env.OVERNIGHT);
  // Resolve `feel` to its word here so no bare 1-5 reaches the prompt.
  const activities = withFeelLabels(rawActivities);

  const plan = JSON.parse(fs.readFileSync("data/current-plan.json", "utf8"));
  const changelog = JSON.parse(fs.readFileSync("data/changelog.json", "utf8"));
  const session = readJsonIfExists(`data/sessions/${today}.json`);

  const recentWellness = Array.isArray(wellness) ? wellness.slice(-10) : wellness;
  const recentChangelog = Array.isArray(changelog) ? changelog.slice(-8) : changelog;
  const todaysActivities = Array.isArray(activities)
    ? activities.filter((a) => String(a.start_date_local ?? a.start_date ?? "").slice(0, 10) === today)
    : [];

  const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];
  const plannedLoadOn = (d) => {
    for (const w of plan.weeks ?? []) {
      const i = Math.round((new Date(d + "T00:00:00Z") - new Date(w.start + "T00:00:00Z")) / 864e5);
      if (i >= 0 && i < 7) return w.plannedDailyLoad?.[DAYS[i]] ?? 0;
    }
    return null;
  };
  const actsOn = (d) =>
    (Array.isArray(activities) ? activities : [])
      .filter((a) => String(a.start_date_local ?? a.start_date ?? "").slice(0, 10) === d)
      .map((a) => ({ name: a.name, type: a.type, km: +((a.distance || 0) / 1000).toFixed(1), min: Math.round((a.moving_time || 0) / 60), dplus: Math.round(a.total_elevation_gain || 0), load: a.icu_training_load, rpe: a.icu_rpe, feel: a.feel }));
  const plannedVsDone = [];
  for (let i = -10; i <= 4; i++) {
    const d = addDaysIso(today, i);
    const sess = readJsonIfExists(`data/sessions/${d}.json`);
    plannedVsDone.push({
      date: d,
      plannedLoad: plannedLoadOn(d),
      prescribed: sess ? { title: sess.title ?? sess.name ?? null, summary: sess.summary ?? sess.description ?? null, estimatedLoad: sess.estimatedLoad ?? null } : null,
      done: i <= 0 ? actsOn(d) : undefined,
    });
  }

  const userPrompt = `Today: ${today}
Race target: ${plan.race.name}, ${plan.race.date}, ${plan.race.distanceKm}km / ${plan.race.dPlus}m D+

Recent wellness (last 10 entries, oldest first):
${JSON.stringify(recentWellness, null, 1)}

Planned vs done, -10 to +4 days (done is only filled up to today; an empty done on a past day with a prescribed session = missed):
${JSON.stringify(plannedVsDone, null, 1)}

Today's prescribed session (null = rest day or not written yet):
${JSON.stringify(session, null, 1)}

Activities completed today so far (empty array = nothing logged yet, this is still a pre-session briefing):
${JSON.stringify(todaysActivities, null, 1)}

Recent activities (last 30 days, for trend context):
${JSON.stringify(activities, null, 1)}

Current living plan:
${JSON.stringify(plan, null, 1)}

Recent coach decisions (changelog, last 8 entries):
${JSON.stringify(recentChangelog, null, 1)}

Write today's briefing.`;

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "x-api-key": ANTHROPIC_API_KEY,
      "anthropic-version": "2023-06-01",
      "content-type": "application/json",
    },
    body: JSON.stringify({
      model: "claude-sonnet-5",
      max_tokens: 1500,
      thinking: { type: "disabled" },
      system: SYSTEM_PROMPT,
      messages: [{ role: "user", content: userPrompt }],
      tools: [BRIEFING_TOOL],
      tool_choice: { type: "tool", name: "write_briefing" },
    }),
  });
  if (!res.ok) throw new Error(`Anthropic API -> ${res.status} ${await res.text()}`);
  const data = await res.json();

  const toolUse = (data.content ?? []).find((b) => b.type === "tool_use" && b.name === "write_briefing");
  if (!toolUse) {
    throw new Error(
      `Claude did not call write_briefing (stop_reason: ${data.stop_reason}). Full response:\n${JSON.stringify(data)}`
    );
  }
  const parsed = toolUse.input ?? {};

  const briefing = {
    date: today,
    generatedAt: new Date().toISOString(),
    headline: String(parsed.headline ?? "").trim(),
    summary: String(parsed.summary ?? "").trim(),
    flags: Array.isArray(parsed.flags) ? parsed.flags.map(String) : [],
    suggestedChange: parsed.suggestedChange ? String(parsed.suggestedChange).trim() || null : null,
  };
  if (!briefing.headline || !briefing.summary) {
    throw new Error(`Model response missing headline or summary:\n${JSON.stringify(parsed)}`);
  }

  fs.writeFileSync("data/briefing.json", JSON.stringify(briefing, null, 2) + "\n");
  console.log("Wrote data/briefing.json:", briefing.headline);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
