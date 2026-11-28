import { createHmac } from "node:crypto";

export type TotpAlgorithm = "SHA1" | "SHA256" | "SHA512";

const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function normalizeSecret(secret: string): string {
  return secret.replace(/[\s=-]+/g, "").toUpperCase();
}

export function isValidBase32(secret: string): boolean {
  const cleaned = normalizeSecret(secret);
  return cleaned.length >= 8 && /^[A-Z2-7]+$/.test(cleaned);
}

export function base32Decode(secret: string): Buffer {
  const cleaned = normalizeSecret(secret);
  let bits = "";
  for (const char of cleaned) {
    const value = BASE32.indexOf(char);
    if (value < 0) throw new Error("invalid base32");
    bits += value.toString(2).padStart(5, "0");
  }
  const bytes: number[] = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) {
    bytes.push(parseInt(bits.slice(i, i + 8), 2));
  }
  return Buffer.from(bytes);
}

export function normalizeAlgorithm(value: unknown): TotpAlgorithm {
  const raw = String(value ?? "SHA1")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  if (raw === "SHA256" || raw === "SHA512" || raw === "SHA1") return raw;
  return "SHA1";
}

export function generateTotp(
  secret: string,
  options: {
    algorithm?: TotpAlgorithm;
    digits?: number;
    period?: number;
    nowMs?: number;
  } = {},
): { code: string; expiresIn: number; period: number } {
  const algorithm = options.algorithm ?? "SHA1";
  const digits = clampInt(options.digits ?? 6, 6, 8);
  const period = clampInt(options.period ?? 30, 15, 120);
  const nowMs = options.nowMs ?? Date.now();
  const counter = Math.floor(nowMs / 1000 / period);
  const key = base32Decode(secret);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const digest = createHmac(algorithm.toLowerCase(), key).update(msg).digest();
  const offset = digest[digest.length - 1]! & 0x0f;
  const binary =
    ((digest[offset]! & 0x7f) << 24) |
    ((digest[offset + 1]! & 0xff) << 16) |
    ((digest[offset + 2]! & 0xff) << 8) |
    (digest[offset + 3]! & 0xff);
  const code = String(binary % 10 ** digits).padStart(digits, "0");
  const expiresIn = period - (Math.floor(nowMs / 1000) % period);
  return { code, expiresIn, period };
}

export function clampInt(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.trunc(value)));
}

export interface ParsedOtpAuth {
  type: "totp";
  label: string;
  issuer: string;
  secret: string;
  algorithm: TotpAlgorithm;
  digits: number;
  period: number;
}

export function parseOtpAuthUri(uri: string): ParsedOtpAuth | null {
  const trimmed = uri.trim();
  if (!trimmed.toLowerCase().startsWith("otpauth://")) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== "otpauth:") return null;
  if (parsed.hostname.toLowerCase() !== "totp") return null;

  const path = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
  const params = parsed.searchParams;
  const secret = params.get("secret") ?? "";
  if (!isValidBase32(secret)) return null;

  let issuer = params.get("issuer") ?? "";
  let label = path;
  if (path.includes(":")) {
    const idx = path.indexOf(":");
    const fromLabel = path.slice(0, idx);
    label = path.slice(idx + 1);
    if (!issuer) issuer = fromLabel;
  }

  return {
    type: "totp",
    label: label.trim() || "Account",
    issuer: issuer.trim(),
    secret: normalizeSecret(secret),
    algorithm: normalizeAlgorithm(params.get("algorithm")),
    digits: clampInt(Number(params.get("digits") ?? 6), 6, 8),
    period: clampInt(Number(params.get("period") ?? 30), 15, 120),
  };
}
