import { toSafeHttpsUrl, toSafeRedirectUrl } from "../safeUrl";

describe("safeUrl (SEC-003)", () => {
  describe("toSafeHttpsUrl", () => {
    it("allows valid https URLs", () => {
      expect(toSafeHttpsUrl("https://rzp.io/i/abc123")).toBe("https://rzp.io/i/abc123");
      expect(toSafeHttpsUrl("  https://api.digitallocker.gov.in/public/oauth2/1/authorize?x=1  ")).toBe(
        "https://api.digitallocker.gov.in/public/oauth2/1/authorize?x=1",
      );
    });

    it("rejects javascript:, data:, vbscript:, http:, and relative URLs", () => {
      expect(toSafeHttpsUrl("javascript:alert(1)")).toBeNull();
      expect(toSafeHttpsUrl("JAVASCRIPT:alert(1)")).toBeNull();
      expect(toSafeHttpsUrl("java\tscript:alert(1)")).toBeNull();
      expect(toSafeHttpsUrl("data:text/html,<script>alert(1)</script>")).toBeNull();
      expect(toSafeHttpsUrl("vbscript:msgbox(1)")).toBeNull();
      expect(toSafeHttpsUrl("http://evil.example/pay")).toBeNull();
      expect(toSafeHttpsUrl("//evil.example/pay")).toBeNull();
      expect(toSafeHttpsUrl("/pay/abc")).toBeNull();
      expect(toSafeHttpsUrl("")).toBeNull();
      expect(toSafeHttpsUrl(null)).toBeNull();
    });
  });

  describe("toSafeRedirectUrl", () => {
    it("allows safe same-origin relative paths and https URLs", () => {
      expect(toSafeRedirectUrl("/pay/token-123")).toBe("/pay/token-123");
      expect(toSafeRedirectUrl("/check-in?ref=42&t=abc")).toBe("/check-in?ref=42&t=abc");
      expect(toSafeRedirectUrl("https://atlastays.com/check-in")).toBe("https://atlastays.com/check-in");
    });

    it("rejects protocol-relative, backslash-relative, and dangerous schemes", () => {
      expect(toSafeRedirectUrl("//evil.example/phish")).toBeNull();
      expect(toSafeRedirectUrl("/\\evil.example/phish")).toBeNull();
      expect(toSafeRedirectUrl("javascript:alert(1)")).toBeNull();
      expect(toSafeRedirectUrl("data:text/html,hi")).toBeNull();
      expect(toSafeRedirectUrl("http://insecure.example/")).toBeNull();
      expect(toSafeRedirectUrl("relative/path")).toBeNull();
    });
  });
});
