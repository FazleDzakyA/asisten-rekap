import { NextRequest, NextResponse } from "next/server";
import {
  SESSION_COOKIE_NAME,
  getConfiguredPin,
  verifySessionToken,
} from "@/lib/auth";
import { DEFAULT_PRESETS } from "@/lib/presets";

export async function GET(request: NextRequest) {
  const pin = getConfiguredPin();
  if (!pin) {
    return NextResponse.json(
      { authenticated: false, pinConfigured: false },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }

  const token = request.cookies.get(SESSION_COOKIE_NAME)?.value;
  const authenticated = verifySessionToken(token, pin);

  if (!authenticated) {
    return NextResponse.json(
      { authenticated: false, pinConfigured: true },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }

  return NextResponse.json(
    { authenticated: true, pinConfigured: true, presets: DEFAULT_PRESETS },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );
}
