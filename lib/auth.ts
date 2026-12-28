import { createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "pirin_session";

/** The login is off until APP_PASSWORD is set, so a deploy can never lock the athlete out. */
export const authEnabled = () => Boolean(process.env.APP_PASSWORD);

export const sessionToken = () =>
  createHmac("sha256", process.env.APP_PASSWORD ?? "").update("pirin-session-v1").digest("hex");

export function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
