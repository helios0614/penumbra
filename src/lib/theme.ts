export type ThemeMode = "light" | "dark" | "system";
export type ResolvedThemeMode = Exclude<ThemeMode, "system">;

export interface ThemeColorPreset {
  name: string;
  value: string;
}

export const THEME_COLOR_PRESETS: ThemeColorPreset[] = [
  { name: "珊瑚", value: "#F4845F" },
  { name: "琥珀", value: "#D4924A" },
  { name: "落日", value: "#C4553A" },
  { name: "森林", value: "#4A8F6B" },
  { name: "海蓝", value: "#4A6FD4" },
  { name: "薰衣草", value: "#8B6BC4" },
  { name: "石墨", value: "#6B6560" },
  { name: "玫瑰", value: "#C44A6B" },
];

export const AI_COLOR_PRESETS: ThemeColorPreset[] = [
  { name: "云蓝", value: "#7BA7BC" },
  { name: "青瓷", value: "#5F9E91" },
  { name: "鸢尾", value: "#7D73B5" },
  { name: "暮紫", value: "#956C9F" },
  { name: "海蓝", value: "#527FA8" },
  { name: "松绿", value: "#5C8A72" },
  { name: "暖杏", value: "#C98663" },
  { name: "石墨", value: "#6B7175" },
];

export const DEFAULT_THEME_COLOR = THEME_COLOR_PRESETS[0].value;
export const DEFAULT_AI_COLOR = AI_COLOR_PRESETS[0].value;
export const DEFAULT_THEME_MODE: ThemeMode = "system";

export function resolveThemeMode(mode: ThemeMode): ResolvedThemeMode {
  if (mode !== "system") return mode;
  if (typeof window === "undefined") return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function syncThemeMode(mode: ThemeMode): ResolvedThemeMode {
  const resolvedMode = resolveThemeMode(mode);
  if (typeof document === "undefined") return resolvedMode;

  document.documentElement.classList.toggle("dark", resolvedMode === "dark");
  document.documentElement.style.colorScheme = resolvedMode;
  return resolvedMode;
}

export function normalizeThemeColor(value: string): string | null {
  const normalized = value.trim();
  if (!/^#[0-9a-f]{6}$/i.test(normalized)) return null;
  return normalized.toUpperCase();
}

function srgbToLinear(channel: number): number {
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function linearToSrgb(channel: number): number {
  return channel <= 0.0031308 ? 12.92 * channel : 1.055 * (channel ** (1 / 2.4)) - 0.055;
}

function rgbToOklab(r: number, g: number, b: number): [number, number, number] {
  const lr = srgbToLinear(r);
  const lg = srgbToLinear(g);
  const lb = srgbToLinear(b);
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [
    0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s,
  ];
}

function oklabToLinearRgb(L: number, a: number, b: number): [number, number, number] {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.2914855480 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
  ];
}

function inLinearGamut([r, g, b]: [number, number, number]): boolean {
  return r >= -1e-6 && r <= 1 + 1e-6 && g >= -1e-6 && g <= 1 + 1e-6 && b >= -1e-6 && b <= 1 + 1e-6;
}

function oklchToHexInGamut(L: number, C: number, H: number): string {
  const cosH = Math.cos(H);
  const sinH = Math.sin(H);
  const toLinear = (chroma: number) => oklabToLinearRgb(L, chroma * cosH, chroma * sinH);

  let linear = toLinear(C);
  if (!inLinearGamut(linear)) {
    let low = 0;
    let high = C;
    for (let i = 0; i < 16; i += 1) {
      const mid = (low + high) / 2;
      if (inLinearGamut(toLinear(mid))) low = mid;
      else high = mid;
    }
    linear = toLinear(low);
  }

  const channels = linear.map((channel) => (
    Math.max(0, Math.min(255, Math.round(linearToSrgb(Math.max(0, Math.min(1, channel))) * 255)))
      .toString(16)
      .padStart(2, "0")
  ));
  return `#${channels.join("")}`.toUpperCase();
}

function getTintedDarkForeground(hex: string): string {
  const r = Number.parseInt(hex.slice(1, 3), 16) / 255;
  const g = Number.parseInt(hex.slice(3, 5), 16) / 255;
  const b = Number.parseInt(hex.slice(5, 7), 16) / 255;
  const [, a, bLab] = rgbToOklab(r, g, b);
  const chroma = Math.hypot(a, bLab);
  const hue = Math.atan2(bLab, a);
  const targetChroma = Math.min(chroma, 0.125);
  const maxLightness = chroma > 0.02 ? 0.39 : 0.33;
  const targetContrast = 4.8;

  const ceiling = oklchToHexInGamut(maxLightness, targetChroma, hue);
  if (getContrastRatio(ceiling, hex) >= targetContrast) return ceiling;

  let low = 0.14;
  let high = maxLightness;
  let best = oklchToHexInGamut(low, targetChroma, hue);
  for (let i = 0; i < 18; i += 1) {
    const mid = (low + high) / 2;
    const candidate = oklchToHexInGamut(mid, targetChroma, hue);
    if (getContrastRatio(candidate, hex) >= targetContrast) {
      best = candidate;
      low = mid;
    } else {
      high = mid;
    }
  }
  return best;
}

export function getThemeForeground(hex: string): string {
  const r = Number.parseInt(hex.slice(1, 3), 16);
  const g = Number.parseInt(hex.slice(3, 5), 16);
  const b = Number.parseInt(hex.slice(5, 7), 16);
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  return luminance > 0.64 ? getTintedDarkForeground(hex) : "#FFFFFF";
}

function getRelativeLuminance(hex: string): number {
  const channels = [hex.slice(1, 3), hex.slice(3, 5), hex.slice(5, 7)]
    .map((channel) => srgbToLinear(Number.parseInt(channel, 16) / 255));

  return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}

function getContrastRatio(first: string, second: string): number {
  const firstLuminance = getRelativeLuminance(first);
  const secondLuminance = getRelativeLuminance(second);
  return (
    (Math.max(firstLuminance, secondLuminance) + 0.05)
    / (Math.min(firstLuminance, secondLuminance) + 0.05)
  );
}

function getHighContrastForeground(hex: string): "#FFFFFF" | "#111110" {
  return getContrastRatio(hex, "#111110") >= getContrastRatio(hex, "#FFFFFF")
    ? "#111110"
    : "#FFFFFF";
}

function mixHex(color: string, target: string, amount: number): string {
  const channels = [1, 3, 5].map((start) => {
    const sourceChannel = Number.parseInt(color.slice(start, start + 2), 16);
    const targetChannel = Number.parseInt(target.slice(start, start + 2), 16);
    return Math.round(sourceChannel + (targetChannel - sourceChannel) * amount)
      .toString(16)
      .padStart(2, "0");
  });

  return `#${channels.join("")}`.toUpperCase();
}

function getReadableThemeInk(color: string, surface: string, target: string): string {
  const minimumContrast = 5.5;
  if (getContrastRatio(color, surface) >= minimumContrast) return color;

  for (let step = 1; step <= 25; step += 1) {
    const candidate = mixHex(color, target, step / 25);
    if (getContrastRatio(candidate, surface) >= minimumContrast) return candidate;
  }

  return target;
}

function applyThemeInk(color: string): void {
  document.documentElement.style.setProperty(
    "--theme-primary-ink-light",
    getReadableThemeInk(color, "#FAFAF8", "#1A1A1A"),
  );
  document.documentElement.style.setProperty(
    "--theme-primary-ink-dark",
    getReadableThemeInk(color, "#1A1A18", "#E8E8E4"),
  );
}

export function applyThemeColor(color: string | null): void {
  const style = document.documentElement.style;
  if (color === null) {
    style.removeProperty("--color-theme");
    style.removeProperty("--color-primary-foreground");
    style.removeProperty("--theme-primary-ink-light");
    style.removeProperty("--theme-primary-ink-dark");
    return;
  }

  style.setProperty("--color-theme", color);
  style.setProperty("--color-primary-foreground", getThemeForeground(color));
  applyThemeInk(color);
}

export function applyAiColor(color: string | null): void {
  const style = document.documentElement.style;
  if (color === null) {
    style.removeProperty("--ai-theme-color");
    style.removeProperty("--ai-theme-foreground");
    return;
  }

  style.setProperty("--ai-theme-color", color);
  style.setProperty("--ai-theme-foreground", getHighContrastForeground(color));
}
