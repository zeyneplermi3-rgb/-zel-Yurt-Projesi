import crypto from "crypto";
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";

export type AuthRole = "ogrenci" | "yonetici" | "superadmin";

export interface ServerSessionPayload {
  role: AuthRole;
  name: string;
  details: string;
  identifier: string;
  selectedYurtId: string;
  selectedYurtName: string;
  rememberMe: boolean;
  iat: number;
  exp: number;
}

export const AUTH_COOKIE_NAME = "yurtify_auth_token";
export const TAB_AUTH_HEADER = "x-yurtify-tab-token";

const SHORT_SESSION_SECONDS = 8 * 60 * 60; // 8 saat
const REMEMBER_SESSION_SECONDS = 30 * 24 * 60 * 60; // 30 gun

const globalSecretHolder = globalThis as unknown as {
  __yurtifyEphemeralAuthSecret?: string;
};

function getSigningSecret(): string {
  const raw =
    process.env.AUTH_SESSION_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.FIREBASE_PRIVATE_KEY;

  if (raw && raw.trim().length > 0) {
    return crypto
      .createHash("sha256")
      .update(`yurtify-session-signing-v1:${raw}`)
      .digest("hex");
  }

  if (!globalSecretHolder.__yurtifyEphemeralAuthSecret) {
    globalSecretHolder.__yurtifyEphemeralAuthSecret = crypto
      .randomBytes(32)
      .toString("hex");
  }

  return globalSecretHolder.__yurtifyEphemeralAuthSecret;
}

function toBase64Url(input: Buffer | string): string {
  const buf = typeof input === "string" ? Buffer.from(input, "utf8") : input;
  return buf
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

function fromBase64Url(input: string): Buffer {
  const normalized = input.replace(/-/g, "+").replace(/_/g, "/");
  const padding = (4 - (normalized.length % 4)) % 4;
  return Buffer.from(normalized + "=".repeat(padding), "base64");
}

export function createSignedSessionToken(
  input: Omit<ServerSessionPayload, "iat" | "exp">
): string {
  const nowSec = Math.floor(Date.now() / 1000);
  const ttlSec = input.rememberMe
    ? REMEMBER_SESSION_SECONDS
    : SHORT_SESSION_SECONDS;

  const payload: ServerSessionPayload = {
    ...input,
    iat: nowSec,
    exp: nowSec + ttlSec,
  };

  const encodedPayload = toBase64Url(JSON.stringify(payload));
  const signature = crypto
    .createHmac("sha256", getSigningSecret())
    .update(encodedPayload)
    .digest();

  return `${encodedPayload}.${toBase64Url(signature)}`;
}

export function verifySignedSessionToken(
  token: string | undefined | null
): ServerSessionPayload | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;

  const [encodedPayload, encodedSig] = parts;
  if (!encodedPayload || !encodedSig) return null;

  try {
    const expectedSig = crypto
      .createHmac("sha256", getSigningSecret())
      .update(encodedPayload)
      .digest();
    const providedSig = fromBase64Url(encodedSig);

    if (expectedSig.length !== providedSig.length) return null;
    if (!crypto.timingSafeEqual(expectedSig, providedSig)) return null;

    const decoded = JSON.parse(
      fromBase64Url(encodedPayload).toString("utf8")
    ) as Partial<ServerSessionPayload>;

    if (
      !decoded ||
      (decoded.role !== "ogrenci" &&
        decoded.role !== "yonetici" &&
        decoded.role !== "superadmin") ||
      typeof decoded.exp !== "number"
    ) {
      return null;
    }

    const nowSec = Math.floor(Date.now() / 1000);
    if (decoded.exp <= nowSec) {
      return null;
    }

    return {
      role: decoded.role,
      name: String(decoded.name || ""),
      details: String(decoded.details || ""),
      identifier: String(decoded.identifier || ""),
      selectedYurtId: String(decoded.selectedYurtId || ""),
      selectedYurtName: String(decoded.selectedYurtName || ""),
      rememberMe: Boolean(decoded.rememberMe),
      iat: Number(decoded.iat || nowSec),
      exp: decoded.exp,
    };
  } catch {
    return null;
  }
}

export function setSessionCookie(
  res: NextResponse,
  payload: Omit<ServerSessionPayload, "iat" | "exp">,
  existingToken?: string
): string {
  const token = existingToken || createSignedSessionToken(payload);

  res.cookies.set(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    ...(payload.rememberMe ? { maxAge: REMEMBER_SESSION_SECONDS } : {}),
  });

  return token;
}

export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set(AUTH_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
}

export async function getServerSession(
  req?: NextRequest
): Promise<ServerSessionPayload | null> {
  if (req) {
    const tabToken = req.headers.get(TAB_AUTH_HEADER)?.trim();
    if (tabToken) {
      const tabSession = verifySignedSessionToken(tabToken);
      if (tabSession) return tabSession;
    }
    const token = req.cookies.get(AUTH_COOKIE_NAME)?.value;
    return verifySignedSessionToken(token);
  }
  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;
  return verifySignedSessionToken(token);
}

export async function requireAuth(
  req: NextRequest,
  allowedRoles?: AuthRole[]
): Promise<
  | { ok: true; session: ServerSessionPayload }
  | { ok: false; response: NextResponse }
> {
  const session = await getServerSession(req);
  if (!session) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "Oturum doğrulaması gerekli." },
        { status: 401 }
      ),
    };
  }

  if (allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(session.role)) {
    return {
      ok: false,
      response: NextResponse.json(
        { ok: false, error: "Bu işlem için yetkiniz bulunmuyor." },
        { status: 403 }
      ),
    };
  }

  return { ok: true, session };
}

export function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim();
  }
  return req.headers.get("x-real-ip")?.trim() || "unknown";
}
