import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../..");

describe("index.html boot shell (TASK-7839 / TASK-7822)", () => {
  const html = readFileSync(join(root, "index.html"), "utf8");

  it("inlines a first-paint shell so FCP does not wait for the SPA bundle", () => {
    expect(html).toContain('data-testid="boot-shell"');
    expect(html).toContain("boot-nav");
    expect(html).toContain("boot-hero");
    expect(html).toContain("boot-widget");
    expect(html).toContain("aspect-ratio: 4 / 3");
    expect(html).toContain("--boot-nav-height: 116px");
  });

  it("UX-MKT-B1: boot hero matches hydrated calm warm-ivory 2-column editorial layout without peach/lavender flash", () => {
    expect(html).toContain("grid-template-columns: 1fr 1.1fr");
    expect(html).toContain("min-height: 0");
    expect(html).toContain("background: var(--boot-ivory)");
    expect(html).not.toContain("#fde0c8");
    expect(html).not.toContain("#ccc0ee");
    expect(html).not.toContain("boot-photo");
  });

  it("loads webfonts with display=optional so desktop heading swap cannot CLS", () => {
    expect(html).toContain("font-display: optional");
    expect(html).not.toContain("font-display: swap");
  });
});

describe("navbar.css (TASK-7822)", () => {
  const css = readFileSync(join(root, "src/components/commonComponents/navbar/navbar.css"), "utf8");

  it("reserves desktop nav as nowrap so the fixed header cannot wrap after paint", () => {
    expect(css).toContain("flex-wrap: nowrap");
    expect(css).toContain("min-width: 761px");
  });
});

describe("LazyFallback (TASK-7822 cycle-2)", () => {
  const app = readFileSync(join(root, "src/App.tsx"), "utf8");
  const footer = readFileSync(join(root, "src/components/commonComponents/footer/Footer.tsx"), "utf8");

  it("keeps the route fallback at 100vh so the footer cannot sit in the first viewport", () => {
    expect(app).toContain("minHeight: '100vh'");
    expect(app).not.toContain("minHeight: '50vh'");
  });

  it("gives the footer logo explicit width and height so the unsized image cannot CLS", () => {
    expect(footer).toContain("width={96}");
    expect(footer).toContain("height={96}");
    expect(footer).toContain("h-24 w-24");
  });
});
