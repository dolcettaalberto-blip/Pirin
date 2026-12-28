"use server";

import { updateTag } from "next/cache";
import { cookies } from "next/headers";
import { SESSION_COOKIE, authEnabled, safeEqual, sessionToken } from "@/lib/auth";
import { FEELS, MARKERS, TAGS, withBlood, withCheckIn, type Feel } from "@/lib/checkin";
import { todayIso } from "@/lib/dates";
import { ICU_CACHE_TAG, editWellnessComment } from "@/lib/icu";

export type SaveState = { ok: boolean; message: string } | null;

async function signedIn(): Promise<boolean> {
  const cookie = (await cookies()).get(SESSION_COOKIE)?.value;
  return authEnabled() && Boolean(cookie) && safeEqual(cookie!, sessionToken());
}

async function save(date: string, edit: (comments: string | null) => string): Promise<SaveState> {
  try {
    const result = await editWellnessComment(date, edit);
    if (!result.ok) return { ok: false, message: result.error };
  } catch (e) {
    console.error(e);
    return { ok: false, message: "intervals.icu is unreachable. Nothing was confirmed as saved." };
  }
  updateTag(ICU_CACHE_TAG);
  return { ok: true, message: "Saved" };
}

export async function saveCheckIn(_: SaveState, form: FormData): Promise<SaveState> {
  if (!(await signedIn())) return { ok: false, message: "Log in first." };
  const feel = String(form.get("feel"));
  if (!FEELS.includes(feel as Feel)) return { ok: false, message: "Choose how you feel." };
  const picked = form.getAll("tag").map(String);
  return save(todayIso(), (c) => withCheckIn(c, { feel: feel as Feel, tags: TAGS.filter((t) => picked.includes(t)) }));
}

export async function saveBlood(_: SaveState, form: FormData): Promise<SaveState> {
  if (!(await signedIn())) return { ok: false, message: "Log in first." };
  const marker = String(form.get("marker"));
  const date = String(form.get("date"));
  const remove = form.get("remove") === "1";
  const value = Number(String(form.get("value") ?? "").trim().replace(",", "."));
  if (!MARKERS.some((m) => m.name === marker)) return { ok: false, message: "Choose a marker." };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date)) || date > todayIso())
    return { ok: false, message: "Choose a date, today or earlier." };
  if (!remove && !(value > 0)) return { ok: false, message: "Enter a number above 0." };
  return save(date, (c) => withBlood(c, marker, remove ? null : value));
}
