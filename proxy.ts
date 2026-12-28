import { NextRequest, NextResponse } from "next/server";
import { SESSION_COOKIE, authEnabled, safeEqual, sessionToken } from "@/lib/auth";

export function proxy(request: NextRequest) {
  if (!authEnabled()) return NextResponse.next();

  const cookie = request.cookies.get(SESSION_COOKIE)?.value;
  if (cookie && safeEqual(cookie, sessionToken())) return NextResponse.next();

  const { pathname, searchParams } = request.nextUrl;
  if (pathname.startsWith("/api/")) {
    // Scripted clients (the coach reading /api/digest) use the MCP token.
    const token = process.env.MCP_TOKEN;
    const given = request.headers.get("authorization")?.replace(/^Bearer /i, "") ?? searchParams.get("key");
    if (token && given && safeEqual(given, token)) return NextResponse.next();
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const url = request.nextUrl.clone();
  url.pathname = "/login";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = {
  // /api/mcp checks its own token.
  matcher: ["/((?!login|api/mcp|_next/static|_next/image|favicon.ico|apple-icon.png|manifest.webmanifest|icons/).*)"],
};
