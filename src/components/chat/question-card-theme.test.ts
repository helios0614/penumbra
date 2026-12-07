import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { AI_COLOR_PRESETS, DEFAULT_AI_COLOR } from "@/lib/theme";

const indexCss = readFileSync(new URL("../../index.css", import.meta.url), "utf8");
const chatCss = readFileSync(new URL("./chat.css", import.meta.url), "utf8");
const questionTsx = readFileSync(new URL("./QuestionCard.tsx", import.meta.url), "utf8");
const bubbleSurface = readFileSync(new URL("./bubble-surface.ts", import.meta.url), "utf8");

const lightTheme = indexCss.split("@theme {")[1].split(".dark {")[0];
const darkTheme = indexCss.split(".dark {")[1].split("\n}")[0];
const questionSection = chatCss.slice(chatCss.indexOf(".chat-question-card"));

const hex = (source: string, name: string) => source.match(new RegExp(`${name}:\\s*(#[a-f0-9]{6})`, "i"))![1];
const rgb = (color: string) => [1, 3, 5].map(start => parseInt(color.slice(start, start + 2), 16) / 255);
const mix = (first: number[], second: number[], weight: number) => first.map((v, i) => v * weight + second[i] * (1 - weight));
const luminance = (color: number[]) => color.map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
  .reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
const contrast = (first: number[], second: number[]) => {
  const a = luminance(first), b = luminance(second);
  return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
};
const block = (selector: string) => {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = questionSection.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
  if (!match) throw new Error(`Missing CSS block for ${selector}`);
  return match[1];
};
const weight = (source: string, property: string) => {
  const match = source.match(new RegExp(`${property}:[^;]+?(\\d+)%`));
  if (!match) throw new Error(`Missing color-mix percentage for ${property}`);
  return Number(match[1]) / 100;
};

describe("QUESTION card theme token & contrast contract", () => {
  it("keeps a fully transparent card (no fill, no backdrop blur) with preserved mobile 44px targets", () => {
    expect(questionSection).not.toContain("--glass-bg");
    expect(questionSection).not.toContain("--chat-ai-text");
    expect(questionSection).not.toMatch(/#[0-9a-f]{3,8}\b/i);

    const card = block(".chat-question-card");
    expect(card).toContain("var(--color-ai, var(--color-theme))");
    expect(card).toMatch(/background:\s*transparent;/);
    expect(card).not.toContain("var(--glass-surface)");
    expect(card).not.toContain("var(--chat-ai-surface)");
    expect(card).toContain("var(--glass-inset-shadow)");
    expect(card).not.toContain("backdrop-filter");

    const skip = block(".chat-question-skip");
    expect(skip).toContain("var(--color-muted-foreground)");

    expect(questionTsx).toContain("max-sm:min-h-11");
    expect(questionTsx.match(/max-sm:min-h-11/g)).toHaveLength(3);
  });

  it("uses one deepened AI-theme text color for title and options in every state, slightly lighter than control ink", () => {
    const card = block(".chat-question-card");
    const darkCard = block(".dark .chat-question-card");
    expect(card).toMatch(/--question-text:\s*color-mix\(in srgb, var\(--question-accent\) \d+%, black\);/);
    expect(darkCard).toMatch(/--question-text:\s*color-mix\(in srgb, var\(--question-accent\) \d+%, white\);/);
    expect(weight(card, "--question-text")).toBeGreaterThan(weight(card, "--question-ink"));
    for (const selector of [
      ".chat-question-card",
      ".chat-question-option",
      "button.chat-question-option:hover:not(:disabled),\nbutton.chat-question-option:active:not(:disabled)",
      ".chat-question-option-selected",
    ]) {
      expect(block(selector), selector).toMatch(/(^|;|\s)color:\s*var\(--question-text\);/);
    }
    expect(block(".chat-question-indicator")).toMatch(/color:\s*var\(--question-text\);/);
    expect(questionSection).not.toContain("--question-ink-option");
    // 选项行保持原有实心底色与已选底色，不加描边、不做深色特调、已选勾选标记实心填充。
    expect(block(".chat-question-option")).toContain("var(--question-accent) 5%, transparent");
    expect(block(".chat-question-option-selected")).toContain("var(--question-accent) 17%, transparent");
    expect(block(".chat-question-option-selected")).not.toContain("box-shadow");
    expect(questionSection).not.toContain(".dark .chat-question-option");
    const checkedMark = block(".chat-question-option-selected .chat-question-indicator");
    expect(checkedMark).toContain("background: var(--question-text)");
    expect(checkedMark).toContain("color: var(--question-on-control)");
    expect(questionSection).not.toMatch(/--question-text:[^;]*muted/);

    const lightPage = rgb(hex(lightTheme, "--color-background"));
    const darkPage = rgb(hex(darkTheme, "--color-background"));
    const lightWeight = weight(card, "--question-text");
    const darkWeight = weight(darkCard, "--question-text");
    for (const color of [...AI_COLOR_PRESETS.map(preset => preset.value), DEFAULT_AI_COLOR]) {
      expect(contrast(mix(rgb(color), [0, 0, 0], lightWeight), lightPage), `light text ${color}`).toBeGreaterThanOrEqual(4.4);
    }
    for (const color of [...AI_COLOR_PRESETS.map(preset => preset.value), hex(darkTheme, "--ai-theme-color")]) {
      expect(contrast(mix(rgb(color), [1, 1, 1], darkWeight), darkPage), `dark text ${color}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("matches AI bubble body size for options and keeps the title slightly larger and bolder", () => {
    const bubbleSize = bubbleSurface.match(/text-\[(\d+)px\] leading-\[([\d.]+)\]/)!;
    const optionClass = `text-[${bubbleSize[1]}px] leading-[${bubbleSize[2]}]`;
    expect(questionTsx.match(new RegExp(optionClass.replace(/[[\].]/g, "\\$&"), "g"))).toHaveLength(2);
    const title = questionTsx.match(/<h3[^>]*className="([^"]+)"/)![1];
    const titleSize = Number(title.match(/text-\[(\d+)px\]/)![1]);
    expect(titleSize).toBeGreaterThan(Number(bubbleSize[1]));
    expect(titleSize - Number(bubbleSize[1])).toBeLessThanOrEqual(2);
    expect(title).toContain("font-semibold");
    expect(questionTsx).toContain("font-normal");
  });

  it("keeps filled controls, skip and status readable (WCAG AA) across AI presets in light and dark themes", () => {
    const lightCardRule = block(".chat-question-card");
    const darkCardRule = block(".dark .chat-question-card");
    const lightPage = rgb(hex(lightTheme, "--color-background"));
    const lightCardFg = rgb(hex(lightTheme, "--color-card"));
    const darkPage = rgb(hex(darkTheme, "--color-background"));
    const lightInkWeight = weight(lightCardRule, "--question-ink");
    const darkInkWeight = weight(darkCardRule, "--question-ink");

    for (const color of [...AI_COLOR_PRESETS.map(preset => preset.value), DEFAULT_AI_COLOR]) {
      const ink = mix(rgb(color), [0, 0, 0], lightInkWeight);
      expect(contrast(lightCardFg, ink), `light confirm/check ${color}`).toBeGreaterThanOrEqual(4.5);
    }
    for (const color of [...AI_COLOR_PRESETS.map(preset => preset.value), hex(darkTheme, "--ai-theme-color")]) {
      const ink = mix(rgb(color), [1, 1, 1], darkInkWeight);
      expect(contrast(darkPage, ink), `dark confirm/check ${color}`).toBeGreaterThanOrEqual(4.5);
    }
    expect(contrast(rgb(hex(lightTheme, "--color-muted-foreground")), lightPage)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(rgb(hex(lightTheme, "--color-muted-strong")), lightPage)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(rgb(hex(darkTheme, "--color-muted-foreground")), darkPage)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(rgb(hex(darkTheme, "--color-muted-strong")), darkPage)).toBeGreaterThanOrEqual(4.5);
  });
});
