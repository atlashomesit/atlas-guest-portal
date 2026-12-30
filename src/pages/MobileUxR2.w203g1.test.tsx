/**
 * Mobile UX round 2, bundle w203-g1: the phone-only layout rules of the guest booking flow.
 * jsdom has no layout, so these lock the rules themselves; the pictures and measures live with the sprint.
 */
/// <reference types="node" />
import fs from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), "src", rel), "utf8");

describe("w203-g1 checkout rows", () => {
  const page = read("pages/booking/GuestDetailsPage.tsx");

  test("D1: on phones the hint sits under the title and the arrow stays at the right", () => {
    expect(page).toMatch(/\.gd-disclosure-trigger \{ display: grid; grid-template-columns: minmax\(0, 1fr\) auto;/);
    expect(page).toMatch(/\.gd-disc-side \{ display: contents; \}/);
  });
});
