import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { applyThemeColor, getThemeForeground, THEME_COLOR_PRESETS } from "./theme";

function rgb(hex: string): [number, number, number] {
  return [
    Number.parseInt(hex.slice(1, 3), 16),
    Number.parseInt(hex.slice(3, 5), 16),
    Number.parseInt(hex.slice(5, 7), 16),
  ];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(first: string, second: string): number {
  const a = relativeLuminance(first);
  const b = relativeLuminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function mixWithBlack(hex: string, amount: number): string {
  const channels = rgb(hex).map((c) => Math.round(c * (1 - amount)).toString(16).padStart(2, "0"));
  return `#${channels.join("")}`.toUpperCase();
}

describe("getThemeForeground", () => {
  it("keeps white foreground for all light-mode presets including default coral", () => {
    for (const preset of THEME_COLOR_PRESETS) {
      expect(getThemeForeground(preset.value), preset.name).toBe("#FFFFFF");
    }
  });

  it("derives same-hue dark tinted ink with readable resting and hover contrast on light colors", () => {
    const cases = [
      { name: "pastel coral", bg: "#F3A694", checkHue: ([r, g, b]: [number, number, number]) => r > g && g >= b },
      { name: "dark-mode coral", bg: "#F79E7F", checkHue: ([r, g, b]: [number, number, number]) => r > g && g >= b },
      { name: "pastel mint", bg: "#B7D9B4", checkHue: ([r, g, b]: [number, number, number]) => g > r && g > b },
      { name: "pastel sky", bg: "#A8CBE0", checkHue: ([r, g, b]: [number, number, number]) => b > r && g > r },
      { name: "pastel lavender", bg: "#CBBCEB", checkHue: ([r, g, b]: [number, number, number]) => b > g && r > g },
      { name: "pastel yellow", bg: "#F6E298", checkHue: ([r, g, b]: [number, number, number]) => r > b && g > b },
      { name: "pastel rose", bg: "#F5B8C8", checkHue: ([r, g, b]: [number, number, number]) => r > g && b > g },
    ];

    for (const { name, bg, checkHue } of cases) {
      const fg = getThemeForeground(bg);
      expect(fg, name).toMatch(/^#[0-9A-F]{6}$/);
      expect(fg, name).not.toBe("#FFFFFF");
      expect(fg, name).not.toBe("#111110");
      expect(checkHue(rgb(fg)), `${name} (${bg} -> ${fg}) should preserve hue`).toBe(true);
      expect(contrastRatio(fg, bg), `${name} resting contrast`).toBeGreaterThanOrEqual(4.8);
      expect(contrastRatio(fg, mixWithBlack(bg, 0.12)), `${name} hover contrast`).toBeGreaterThanOrEqual(3.7);
    }
  });

  it("keeps achromatic light themes neutral and crisp rather than washed-out gray", () => {
    for (const bg of ["#FFFFFF", "#D4D2CE"]) {
      const fg = getThemeForeground(bg);
      const [r, g, b] = rgb(fg);
      expect(Math.max(r, g, b) - Math.min(r, g, b)).toBeLessThanOrEqual(6);
      expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(7.5);
    }
  });

  it("matches the default dark-mode primary foreground token in index.css", () => {
    const css = readFileSync(resolve(process.cwd(), "src/index.css"), "utf8");
    const darkBlock = /\.dark\s*\{[\s\S]*?\n\}/.exec(css)?.[0] ?? "";
    const themeMatch = /--color-theme:\s*(#[0-9a-fA-F]{6})/.exec(darkBlock);
    const fgMatch = /--color-primary-foreground:\s*(#[0-9a-fA-F]{6})/.exec(darkBlock);
    expect(themeMatch).not.toBeNull();
    expect(fgMatch).not.toBeNull();
    expect(fgMatch![1].toUpperCase()).toBe(getThemeForeground(themeMatch![1].toUpperCase()));
  });
});

describe("applyThemeColor", () => {
  it("sets and clears --color-primary-foreground on documentElement", () => {
    const store = new Map<string, string>();
    const prevDocument = globalThis.document;
    globalThis.document = {
      documentElement: {
        style: {
          setProperty: (k: string, v: string) => store.set(k, v),
          removeProperty: (k: string) => { store.delete(k); },
        },
      },
    } as unknown as Document;

    try {
      applyThemeColor("#F3A694");
      expect(store.get("--color-theme")).toBe("#F3A694");
      expect(store.get("--color-primary-foreground")).toBe(getThemeForeground("#F3A694"));

      applyThemeColor(null);
      expect(store.has("--color-theme")).toBe(false);
      expect(store.has("--color-primary-foreground")).toBe(false);
    } finally {
      globalThis.document = prevDocument;
    }
  });
});
