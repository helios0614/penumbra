import {
  Apple,
  Bike,
  BookOpen,
  Brain,
  Clock3,
  Code2,
  Coffee,
  Droplet,
  Dumbbell,
  Flame,
  Flower2,
  Footprints,
  Heart,
  Leaf,
  Moon,
  Music2,
  PenLine,
  Pill,
  Sparkles,
  Sun,
  Utensils,
  type LucideIcon,
} from "lucide-react";

export interface HabitIconOption {
  readonly id: string;
  readonly label: string;
  readonly icon: LucideIcon;
}

export const HABIT_ICON_OPTIONS: readonly HabitIconOption[] = [
  { id: "droplet", label: "饮水", icon: Droplet },
  { id: "book-open", label: "阅读", icon: BookOpen },
  { id: "footprints", label: "步行", icon: Footprints },
  { id: "moon", label: "睡眠", icon: Moon },
  { id: "dumbbell", label: "健身", icon: Dumbbell },
  { id: "brain", label: "学习", icon: Brain },
  { id: "pen-line", label: "写作", icon: PenLine },
  { id: "sun", label: "早起", icon: Sun },
  { id: "heart", label: "身心", icon: Heart },
  { id: "bike", label: "骑行", icon: Bike },
  { id: "coffee", label: "咖啡", icon: Coffee },
  { id: "apple", label: "蔬果", icon: Apple },
  { id: "pill", label: "服药", icon: Pill },
  { id: "utensils", label: "饮食", icon: Utensils },
  { id: "music", label: "音乐", icon: Music2 },
  { id: "leaf", label: "冥想", icon: Leaf },
  { id: "flower", label: "舒展", icon: Flower2 },
  { id: "flame", label: "专注", icon: Flame },
  { id: "clock", label: "定时", icon: Clock3 },
  { id: "code", label: "编程", icon: Code2 },
  { id: "sparkles", label: "日常", icon: Sparkles },
];

export const DEFAULT_HABIT_ICON = "droplet";

const ICON_MAP = new Map<string, LucideIcon>(HABIT_ICON_OPTIONS.map((item) => [item.id, item.icon]));

const ICON_ALIASES: Readonly<Record<string, LucideIcon>> = {
  book: BookOpen,
  footsteps: Footprints,
  water: Droplet,
  sleep: Moon,
  run: Footprints,
  study: Brain,
  write: PenLine,
};

export function resolveHabitIcon(iconId: string): LucideIcon {
  const normalized = iconId.trim().toLowerCase();
  return ICON_MAP.get(normalized) ?? ICON_ALIASES[normalized] ?? Sparkles;
}

export function HabitIcon({
  icon,
  className,
  strokeWidth = 1.85,
}: {
  readonly icon: string;
  readonly className?: string;
  readonly strokeWidth?: number;
}) {
  const Icon = resolveHabitIcon(icon);
  return <Icon className={className} strokeWidth={strokeWidth} aria-hidden="true" />;
}
