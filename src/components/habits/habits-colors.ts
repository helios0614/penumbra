import type { CSSProperties } from "react";

export interface HabitColorPreset {
  readonly name: string;
  readonly value: string;
}

export const HABIT_COLOR_PRESETS: readonly HabitColorPreset[] = [
  { name: "雾蓝", value: "#8EADC8" },
  { name: "鼠尾草", value: "#A6BEA0" },
  { name: "淡紫", value: "#B6A0CC" },
  { name: "烟粉", value: "#E2AAA9" },
  { name: "暖杏", value: "#DDB28B" },
  { name: "柔黄", value: "#DFCA88" },
  { name: "青岚", value: "#8DBDB9" },
  { name: "云灰", value: "#A2A9B7" },
  { name: "藕紫", value: "#C58EA8" },
  { name: "晴岚", value: "#8D9FCE" },
  { name: "苔绿", value: "#B3B58A" },
  { name: "陶土", value: "#B9A49A" },
];

export const DEFAULT_HABIT_COLOR = HABIT_COLOR_PRESETS[0].value;

const BACKEND_HEX_RE = /^#(?:[0-9A-Fa-f]{3}|[0-9A-Fa-f]{4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/;

export function isValidHabitHex(value: string): boolean {
  return BACKEND_HEX_RE.test(value.trim());
}

/** Expand 3/4/6/8-char HEX into a 6-char uppercase RGB hex for contrast math & color inputs. */
export function toSixDigitHex(value: string): string | null {
  const trimmed = value.trim();
  if (!BACKEND_HEX_RE.test(trimmed)) return null;
  const raw = trimmed.slice(1);
  if (raw.length === 3 || raw.length === 4) {
    return `#${raw[0]}${raw[0]}${raw[1]}${raw[1]}${raw[2]}${raw[2]}`.toUpperCase();
  }
  return `#${raw.slice(0, 6)}`.toUpperCase();
}

function srgbToLinear(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function getRelativeLuminance(hex: string): number {
  const channels = [hex.slice(1, 3), hex.slice(3, 5), hex.slice(5, 7)].map((part) =>
    srgbToLinear(Number.parseInt(part, 16) / 255),
  );
  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function getContrastRatio(first: string, second: string): number {
  const a = getRelativeLuminance(first);
  const b = getRelativeLuminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

function mixHex(color: string, target: string, amount: number): string {
  const channels = [1, 3, 5].map((start) => {
    const src = Number.parseInt(color.slice(start, start + 2), 16);
    const dst = Number.parseInt(target.slice(start, start + 2), 16);
    return Math.round(src + (dst - src) * amount)
      .toString(16)
      .padStart(2, "0");
  });
  return `#${channels.join("")}`.toUpperCase();
}

function deriveReadableInk(hex: string, surface: string, target: string, minContrast = 4.8): string {
  if (getContrastRatio(hex, surface) >= minContrast) return hex;
  for (let step = 1; step <= 25; step += 1) {
    const candidate = mixHex(hex, target, step / 25);
    if (getContrastRatio(candidate, surface) >= minContrast) return candidate;
  }
  return target;
}

function deriveSolidForeground(hex: string): string {
  return getContrastRatio(hex, "#FFFFFF") >= 3.2 ? "#FFFFFF" : "#1A1A1A";
}

/**
 * Dynamic CSS custom properties derived from a habit's single stored base color.
 * Scoped per habit container so text, icons, bars, and calendar cells remain legible
 * in both light and dark modes without hardcoding multiple theme palettes.
 */
export function habitColorStyle(color: string): CSSProperties {
  const safeHex = toSixDigitHex(color) ?? DEFAULT_HABIT_COLOR;
  const inkLight = deriveReadableInk(safeHex, "#FAFAF8", "#1A1A1A");
  const inkDark = deriveReadableInk(safeHex, "#1A1A18", "#E8E8E4");
  const solidFg = deriveSolidForeground(safeHex);
  return {
    "--habit-color": safeHex,
    "--habit-ink-light": inkLight,
    "--habit-ink-dark": inkDark,
    "--habit-fg": solidFg,
  } as CSSProperties;
}
