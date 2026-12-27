import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SRC_ROOT = resolve(__dirname, "../..");

/**
 * Single-helper architectural guard (TASK-10300081):
 * External Google Maps search/directions links must flow through `src/utils/mapsUrl.ts`
 * so URL sanitization, pin-first precedence, and 'pin' vs 'approx' precision stay unified.
 *
 * Explicitly allowlisted files are limited to static embed/SDK/data fixtures — never hand-rolled
 * guest-facing direction/search anchors.
 */
const ALLOWLIST: Record<string, string> = {
  "src/utils/mapsUrl.ts": "canonical Google Maps link helper",
  "src/data.ts": "static demo iframe embed fixtures (maps.google.com/maps?q=...&output=embed)",
};

const RAW_MAPS_LINK_PATTERNS: Array<{ label: string; regex: RegExp }> = [
  { label: "google.com/maps/search", regex: /google\.com\/maps\/search/i },
  { label: "google.com/maps/dir", regex: /google\.com\/maps\/dir/i },
  { label: "maps.google.com/?q=", regex: /maps\.google\.com\/\?q=/i },
];

const TEST_OR_FIXTURE_PATH =
  /(\.(test|spec|stories)\.[tj]sx?$)|\.d\.ts$|(^|\/)(__tests__|__mocks__|fixtures|testUtils|test)(\/|$)/;

function walkSourceFiles(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = resolve(dir, name);
    const rel = `src/${full.slice(SRC_ROOT.length + 1).replace(/\\/g, "/")}`;
    if (statSync(full).isDirectory()) {
      walkSourceFiles(full, out);
    } else if (/\.[tj]sx?$/.test(name) && !TEST_OR_FIXTURE_PATH.test(rel)) {
      out.push(rel);
    }
  }
  return out;
}

describe("TASK-10300081: Google Maps single-helper architectural guard", () => {
  it("keeps allowlist free of stale paths", () => {
    for (const [relPath, reason] of Object.entries(ALLOWLIST)) {
      expect(existsSync(resolve(SRC_ROOT, "..", relPath)), `stale allowlist entry: ${relPath}`).toBe(true);
      expect(reason.trim().length).toBeGreaterThan(5);
    }
  });

  it("forbids hand-rolled google.com/maps/search, maps/dir, or maps.google.com/?q= URLs outside src/utils/mapsUrl.ts", () => {
    const files = walkSourceFiles(SRC_ROOT).sort();
    expect(files.length).toBeGreaterThan(100);

    const violations: string[] = [];
    for (const relPath of files) {
      if (relPath in ALLOWLIST) continue;
      const content = readFileSync(resolve(SRC_ROOT, "..", relPath), "utf8");
      const lines = content.split(/\r?\n/);
      lines.forEach((lineText, idx) => {
        for (const { label, regex } of RAW_MAPS_LINK_PATTERNS) {
          if (regex.test(lineText)) {
            violations.push(`${relPath}:${idx + 1} constructs raw "${label}" — use src/utils/mapsUrl.ts instead`);
          }
        }
      });
    }

    expect(violations).toEqual([]);
  });
});
