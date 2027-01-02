import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * TASK-10300183: Prevent Capacitor Android WebView keyboard-overlay regression on
 * atlas-guest-portal by pinning `android:windowSoftInputMode="adjustResize"` on `.MainActivity`.
 */
describe("AndroidManifest.xml soft keyboard resize (TASK-10300183)", () => {
  it("pins android:windowSoftInputMode=\"adjustResize\" on .MainActivity", () => {
    const manifestPath = resolve(__dirname, "../android/app/src/main/AndroidManifest.xml");
    const xml = readFileSync(manifestPath, "utf8");
    const mainActivityMatch = xml.match(/<activity\b[^>]*android:name="\.MainActivity"[^>]*>/s);
    expect(mainActivityMatch).not.toBeNull();
    expect(mainActivityMatch?.[0]).toContain('android:windowSoftInputMode="adjustResize"');
  });
});
