import { NextResponse } from "next/server";

/** Liveness probe. Reveals nothing about configuration. */
export function GET() {
  return NextResponse.json({ ok: true, service: "netcreators-voice", time: new Date().toISOString() });
}
