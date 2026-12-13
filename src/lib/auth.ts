import crypto from "node:crypto";

export const SESSION_COOKIE_NAME = "kpu_rekap_session";
const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours

const failedAttempts = new Map<string, { count: number; resetAt: number }>();

export function getConfiguredPin(): string | null {
  const pin = process.env.APP_ACCESS_PIN?.trim();
  return pin && pin.length > 0 ? pin : null;
}

function getSigningSecret(pin: string): Buffer {
  const explicit = process.env.AUTH_SECRET?.trim();
  if (explicit) {
    return crypto.createHash("sha256").update(explicit).digest();
  }
  return crypto
    .createHash("sha256")
    .update(`kpu-rekap-session:${pin}:${process.env.VERCEL_PROJECT_ID || "local"}`)
    .digest();
}

export function verifyPinConstantTime(inputPin: string, expectedPin: string): boolean {
  const a = Buffer.from(inputPin.trim(), "utf8");
  const b = Buffer.from(expectedPin.trim(), "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function createSessionToken(pin: string): string {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS;
  const nonce = crypto.randomBytes(12).toString("hex");
  const payload = `${exp}.${nonce}`;
  const sig = crypto
    .createHmac("sha256", getSigningSecret(pin))
    .update(payload)
    .digest("hex");
  return `${payload}.${sig}`;
}

export function verifySessionToken(token: string | undefined, pin: string): boolean {
  if (!token) return false;
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [expStr, nonce, sig] = parts;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) {
    return false;
  }
  if (!nonce || !sig) return false;

  const expectedSig = crypto
    .createHmac("sha256", getSigningSecret(pin))
    .update(`${expStr}.${nonce}`)
    .digest("hex");

  const a = Buffer.from(sig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function checkRateLimit(ip: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const entry = failedAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    return { allowed: true, retryAfterSec: 0 };
  }
  if (entry.count >= 8) {
    return {
      allowed: false,
      retryAfterSec: Math.ceil((entry.resetAt - now) / 1000),
    };
  }
  return { allowed: true, retryAfterSec: 0 };
}

export function recordFailedAttempt(ip: string) {
  const now = Date.now();
  const entry = failedAttempts.get(ip);
  if (!entry || entry.resetAt <= now) {
    failedAttempts.set(ip, { count: 1, resetAt: now + 10 * 60 * 1000 });
  } else {
    entry.count += 1;
  }
}

export function clearFailedAttempts(ip: string) {
  failedAttempts.delete(ip);
}
