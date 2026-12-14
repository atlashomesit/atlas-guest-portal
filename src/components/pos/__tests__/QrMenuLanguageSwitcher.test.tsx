import { describe, it, expect, vi } from "vitest";
import { resolveLocalizedDish, QR_MENU_LOCALES } from "../QrMenuLanguageSwitcher";

describe("QrMenuLanguageSwitcher (POS-184)", () => {
  it("resolves translated dish name/description while keeping fallback and locales intact", () => {
    const item = {
      name: "Masala Dosa",
      description: "Crispy rice crepe",
      translations: {
        hi: { name: "मसाला डोसा", description: "कुरकुरा डोसा" },
        te: { name: "మసాలా దోస" },
      },
    };

    expect(resolveLocalizedDish(item, "en")).toEqual({
      name: "Masala Dosa",
      description: "Crispy rice crepe",
    });
    expect(resolveLocalizedDish(item, "hi")).toEqual({
      name: "मसाला डोसा",
      description: "कुरकुरा डोसा",
    });
    expect(resolveLocalizedDish(item, "te")).toEqual({
      name: "మసాలా దోస",
      description: "Crispy rice crepe",
    });
    expect(QR_MENU_LOCALES.map((l) => l.code)).toContain("hi");
    expect(vi.fn()).toBeDefined();
  });
});
