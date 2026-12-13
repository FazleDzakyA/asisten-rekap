import { NextRequest, NextResponse } from "next/server";
import {
  SESSION_COOKIE_NAME,
  checkRateLimit,
  clearFailedAttempts,
  createSessionToken,
  getConfiguredPin,
  recordFailedAttempt,
  verifyPinConstantTime,
} from "@/lib/auth";
import { DEFAULT_PRESETS } from "@/lib/presets";

export async function POST(request: NextRequest) {
  const expectedPin = getConfiguredPin();
  if (!expectedPin) {
    return NextResponse.json(
      {
        error:
          "APP_ACCESS_PIN belum disetel di Environment Variables server/Vercel.",
      },
      { status: 500 }
    );
  }

  const ip =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    "unknown";

  const rl = checkRateLimit(ip);
  if (!rl.allowed) {
    return NextResponse.json(
      {
        error: `Terlalu banyak percobaan salah. Coba lagi dalam ${rl.retryAfterSec} detik.`,
      },
      { status: 429 }
    );
  }

  let body: { pin?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Payload tidak valid." }, { status: 400 });
  }

  const inputPin = typeof body.pin === "string" ? body.pin : "";
  if (!verifyPinConstantTime(inputPin, expectedPin)) {
    recordFailedAttempt(ip);
    return NextResponse.json(
      { error: "PIN / Password salah." },
      { status: 401 }
    );
  }

  clearFailedAttempts(ip);
  const token = createSessionToken(expectedPin);

  const response = NextResponse.json(
    { authenticated: true, presets: DEFAULT_PRESETS },
    { status: 200, headers: { "Cache-Control": "no-store" } }
  );

  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 12,
  });

  return response;
}
