import { describe, expect, it } from "vitest";
import {
  generateTotp,
  isValidBase32,
  parseOtpAuthUri,
} from "../../src/backend/totp.js";

// RFC 6238 appendix B test vector (SHA1, secret = "12345678901234567890")
const RFC_SECRET = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";

describe("totp", () => {
  it("matches the RFC 6238 SHA1 vector at a known time", () => {
    const { code } = generateTotp(RFC_SECRET, {
      algorithm: "SHA1",
      digits: 8,
      period: 30,
      nowMs: 1111111109 * 1000,
    });
    expect(code).toBe("07081804");
  });

  it("parses otpauth URIs", () => {
    const parsed = parseOtpAuthUri(
      "otpauth://totp/ACME:alice@example.com?secret=JBSWY3DPEHPK3PXP&issuer=ACME&algorithm=SHA256&digits=8&period=60",
    );
    expect(parsed).toEqual({
      type: "totp",
      label: "alice@example.com",
      issuer: "ACME",
      secret: "JBSWY3DPEHPK3PXP",
      algorithm: "SHA256",
      digits: 8,
      period: 60,
    });
  });

  it("rejects bad secrets", () => {
    expect(isValidBase32("abc")).toBe(false);
    expect(isValidBase32("JBSWY3DPEHPK3PXP")).toBe(true);
  });
});
