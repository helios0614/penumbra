import type { CapabilityField, CapabilityRecord, CapabilityStatus } from "./capability-types";

const titles = { HABIT_QUERY: "查询打卡数据", HABIT_WRITE: "代为打卡", HABIT_CANCEL: "取消打卡" } as const;
type HabitCapability = keyof typeof titles;
export function isHabitCapability(value: string): value is HabitCapability {
  return Object.prototype.hasOwnProperty.call(titles, value);
}

export interface HabitReceiptItem {
  readonly name: string;
  readonly icon?: string;
  readonly color?: string;
  readonly type?: "numeric" | "completion";
  readonly archived: boolean;
  readonly startDate?: string;
  readonly frequency?: string;
  readonly targetText?: string;
  readonly pendingText?: string;
}

export interface HabitReceiptDayEntry {
  readonly date?: string;
  readonly value?: number;
  readonly targetValue?: number;
  readonly unit?: string;
  readonly completed?: boolean;
  readonly hasRecord: boolean;
  readonly scheduleNote?: string;
}

export type HabitReceipt =
  | {
      readonly kind: "numeric";
      readonly habitName: string;
      readonly icon?: string;
      readonly color?: string;
      readonly businessDate?: string;
      readonly outcome: "recorded" | "cleared";
      readonly delta?: number;
      readonly value: number;
      readonly targetValue?: number;
      readonly unit?: string;
      readonly completed?: boolean;
    }
  | {
      readonly kind: "completion";
      readonly habitName: string;
      readonly icon?: string;
      readonly color?: string;
      readonly businessDate?: string;
      readonly outcome: "completed" | "cancelled";
    }
  | {
      readonly kind: "replayed";
      readonly habitName: string;
      readonly icon?: string;
      readonly color?: string;
      readonly businessDate?: string;
      readonly savedText?: string;
      readonly value?: number;
      readonly targetValue?: number;
      readonly unit?: string;
      readonly completed?: boolean;
    }
  | {
      readonly kind: "query_list";
      readonly businessDate?: string;
      readonly items: readonly HabitReceiptItem[];
      readonly more: boolean;
    }
  | {
      readonly kind: "query_cumulative";
      readonly habitName: string;
      readonly icon?: string;
      readonly color?: string;
      readonly asOf?: string;
      readonly habitMeta?: HabitReceiptItem;
      readonly stats: {
        readonly completedDays?: number;
        readonly currentStreak?: number;
        readonly longestStreak?: number;
        readonly plannedDays?: number;
        readonly completedPlannedDays?: number;
        readonly completionRate?: number;
      };
    }
  | {
      readonly kind: "query_day";
      readonly habitName: string;
      readonly icon?: string;
      readonly color?: string;
      readonly day: HabitReceiptDayEntry;
    }
  | {
      readonly kind: "query_range";
      readonly habitName: string;
      readonly icon?: string;
      readonly color?: string;
      readonly startDate?: string;
      readonly endDate?: string;
      readonly days: readonly HabitReceiptDayEntry[];
    }
  | {
      readonly kind: "error";
      readonly habitName?: string;
      readonly capabilityTitle: string;
      readonly icon?: string;
      readonly color?: string;
      readonly businessDate?: string;
      readonly status: CapabilityStatus;
      readonly unconfirmed: boolean;
      readonly reason?: string;
      readonly errorCode?: string;
      readonly candidates: readonly HabitReceiptItem[];
      readonly more: boolean;
    };

const HEX_COLOR_RE = /^#(?:[0-9A-Fa-f]{3}|[0-9A-Fa-f]{4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/;

const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const string = (value: unknown) => typeof value === "string" && value.trim() ? value : undefined;
const number = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? value : undefined;
const date = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined;
const validColor = (value: unknown) => {
  const raw = string(value)?.trim();
  return raw && HEX_COLOR_RE.test(raw) ? raw : undefined;
};
const join = (...pieces: Array<string | undefined>) => pieces.filter(Boolean).join(" · ");

export function formatHabitReceiptNumber(value: number): string {
  if (!Number.isFinite(value)) return "0";
  const normalized = Number(value.toPrecision(12));
  return Object.is(normalized, -0) ? "0" : String(normalized);
}

export function formatHabitQuantity(value: number, unit?: string): string {
  const num = formatHabitReceiptNumber(value);
  return unit ? `${num} ${unit}` : num;
}

const errorLabels: Readonly<Record<string, string>> = {
  habit_not_found: "习惯不存在",
  habit_name_ambiguous: "有多个同名习惯，请先确认要操作哪一个",
  invalid_value: "调整后的数值无效，累计值须大于或等于 0",
  habit_ai_not_admitted: "当前对话未获打卡能力授权",
  habit_ai_disabled: "该打卡能力已关闭",
  habit_source_not_committed: "当前回复不具备写入资格",
  habit_generation_incomplete: "回复未完整生成，未执行打卡",
  habit_date_before_start: "业务日期早于习惯开始日",
  future_habit_date: "无法打卡未来日期",
  habit_archived: "该习惯已归档，无法在当前业务日打卡",
  invalid_habit_date: "业务日期无效",
  invalid_date: "业务日期无效",
  invalid_date_range: "日期范围无效",
  habit_range_too_large: "查询范围最多为 31 天",
  habit_type_mismatch: "操作与习惯类型不匹配",
  habit_call_conflict: "该调用与原有记录冲突",
  invalid_habit_arguments: "打卡参数无效",
  habit_record_not_found: "该业务日期暂无记录",
  habit_business_date_changed: "业务日期已变更",
  habit_write_unconfirmed: "提交结果待确认",
  invalid_trigger_config: "业务日配置不可用",
  time_zone_unavailable: "业务日时区不可用",
};

function detailsField(fields: readonly CapabilityField[]) {
  const source = fields.find(field => field.label === "查询详情");
  if (!source) return {};
  try { return object(JSON.parse(source.text)); }
  catch { return {}; }
}

function pickIcon(facts: Record<string, unknown>, habit?: Record<string, unknown>) {
  return string(facts.icon) ?? string(facts.habit_icon) ?? string(object(facts.habit).icon) ?? (habit ? string(habit.icon) : undefined);
}

function pickColor(facts: Record<string, unknown>, habit?: Record<string, unknown>) {
  return validColor(facts.color) ?? validColor(facts.habit_color) ?? validColor(object(facts.habit).color) ?? (habit ? validColor(habit.color) : undefined);
}

function formatRuleParts(data: Record<string, unknown>, unit?: string) {
  const target = number(data.target_value);
  const weekdays = Array.isArray(data.weekdays) ? data.weekdays.flatMap(day =>
    Number.isInteger(day) && day >= 1 && day <= 7 ? [`周${"一二三四五六日"[day - 1]}`] : [],
  ) : [];
  const frequency = data.weekdays === null ? "每天" : weekdays.length ? weekdays.join("、") : undefined;
  const targetText = target === undefined ? undefined : `目标 ${formatHabitQuantity(target, unit)}`;
  return { frequency, targetText };
}

function parseHabitItem(value: unknown): HabitReceiptItem | undefined {
  const habit = object(value), name = string(habit.name);
  if (!name) return undefined;
  const rule = object(habit.rule), pending = object(habit.pending_rule), unit = string(habit.unit);
  const { frequency, targetText } = formatRuleParts(rule, unit);
  const next = date(pending.effective_from);
  const pendingParts = next ? formatRuleParts(pending, unit) : undefined;
  const pendingSummary = pendingParts ? join(pendingParts.frequency, pendingParts.targetText) : undefined;
  return {
    name,
    icon: string(habit.icon),
    color: validColor(habit.color),
    type: habit.type === "numeric" ? "numeric" : habit.type === "completion" ? "completion" : undefined,
    archived: habit.archived === true,
    startDate: date(habit.start_date),
    frequency,
    targetText,
    pendingText: next ? `待生效 ${next}${pendingSummary ? ` ${pendingSummary}` : ""}` : undefined,
  };
}

function habitDescription(item?: HabitReceiptItem) {
  if (!item) return undefined;
  return join(
    item.name,
    item.type === "numeric" ? "数值型" : item.type === "completion" ? "完成型" : undefined,
    item.archived ? "已归档" : undefined,
    item.startDate && `开始于 ${item.startDate}`,
    join(item.frequency, item.targetText) || undefined,
    item.pendingText,
  );
}

function actualValue(record: Record<string, unknown>, unit?: string) {
  const value = number(record.value), target = number(record.target_value);
  if (value === undefined) return undefined;
  return target === undefined ? formatHabitQuantity(value, unit) : `${formatHabitReceiptNumber(value)}/${formatHabitQuantity(target, unit)}`;
}

function parseDayEntry(day: Record<string, unknown>, unit?: string): HabitReceiptDayEntry {
  const rawRecord = day.record;
  const hasRecord = rawRecord !== null && rawRecord !== undefined && typeof rawRecord === "object" && !Array.isArray(rawRecord);
  const record = object(rawRecord);
  const scheduleNote = day.availability === "before_start" ? "尚未开始"
    : day.availability === "archived" ? "已归档"
    : day.planned === false ? "非计划日" : undefined;
  return {
    date: date(day.date),
    value: number(record.value),
    targetValue: number(record.target_value) ?? number(day.target_value),
    unit,
    completed: typeof record.completed === "boolean" ? record.completed : undefined,
    hasRecord,
    scheduleNote,
  };
}

function dayDescription(entry: HabitReceiptDayEntry) {
  const amount = entry.value === undefined ? undefined
    : entry.targetValue === undefined ? formatHabitQuantity(entry.value, entry.unit)
    : `${formatHabitReceiptNumber(entry.value)}/${formatHabitQuantity(entry.targetValue, entry.unit)}`;
  const state = !entry.hasRecord ? "未记录"
    : entry.completed === true ? "已完成"
    : entry.completed === false ? (amount ? "未达标" : "未完成")
    : "未记录";
  return join(amount, state, entry.scheduleNote);
}

export function projectHabitCapability(record: CapabilityRecord, value: unknown): CapabilityRecord {
  if (!isHabitCapability(record.capability)) return record;
  const facts = object(value), data = detailsField(record.fields);
  const name = string(facts.habit_name), businessDate = date(facts.business_date), unit = string(facts.unit);
  const icon = pickIcon(facts), color = pickColor(facts);
  const fields: CapabilityField[] = [];
  const field = (label: string, text?: string | number) => {
    if (text !== undefined && text !== "") fields.push({ label, text: String(text) });
  };
  const finish = (title: string, habit?: HabitReceipt, options?: { status?: CapabilityStatus; summary?: string }): CapabilityRecord => ({
    ...record,
    title,
    status: options?.status ?? record.status,
    fields,
    summary: options?.summary,
    preview: undefined,
    previewLines: undefined,
    ...(habit ? { habit } : {}),
  });

  if (facts.replayed === true) {
    const saved = object(facts.record);
    const savedAmount = actualValue(saved, unit);
    const savedText = savedAmount ?? (saved.completed === true ? "已打卡" : saved.completed === false ? "未完成" : undefined);
    field("日期", businessDate);
    field("已保存记录", savedText);
    return finish(
      join(name ?? titles[record.capability], "本次未重复执行"),
      {
        kind: "replayed",
        habitName: name ?? titles[record.capability],
        icon, color, businessDate, savedText,
        value: number(saved.value),
        targetValue: number(saved.target_value),
        unit,
        completed: typeof saved.completed === "boolean" ? saved.completed : undefined,
      },
      { status: "skipped", summary: businessDate },
    );
  }

  if (record.status !== "success") {
    const code = string(facts.error_code);
    const reason = code && Object.prototype.hasOwnProperty.call(errorLabels, code) ? errorLabels[code] : undefined;
    const candidates = Array.isArray(data.candidates)
      ? data.candidates.map(parseHabitItem).filter((item): item is HabitReceiptItem => !!item)
      : [];
    const safeCode = code && /^[a-z_]+$/.test(code) ? code : undefined;
    const unconfirmed = record.status === "unknown" || code === "habit_write_unconfirmed";
    field("原因", reason);
    if (safeCode) field("服务端代码", safeCode);
    if (candidates.length) field("同名候选", candidates.map(habitDescription).filter(Boolean).join("\n"));
    if (data.more === true) field("查询范围", "还有其他候选。");
    return finish(
      join(name ?? titles[record.capability], reason),
      {
        kind: "error",
        habitName: name,
        capabilityTitle: titles[record.capability],
        icon, color, businessDate,
        status: record.status,
        unconfirmed,
        reason,
        errorCode: safeCode,
        candidates,
        more: data.more === true,
      },
      { summary: businessDate },
    );
  }

  if (record.capability !== "HABIT_QUERY") {
    const saved = object(facts.record), delta = number(facts.delta), savedVal = number(saved.value), targetVal = number(saved.target_value);
    const amount = actualValue(saved, unit);
    const change = delta === undefined ? undefined : `${delta > 0 ? "+" : ""}${formatHabitQuantity(delta, unit)}`;
    const isCancel = facts.operation === "cancel_day" || record.capability === "HABIT_CANCEL";
    const habitName = name ?? titles[record.capability];

    if (isCancel && savedVal !== undefined) {
      field("日期", businessDate);
      field("本次记录", "已清零");
      field("当日累计", amount);
      return finish(
        join(habitName, "已清零"),
        {
          kind: "numeric", habitName, icon, color, businessDate,
          outcome: "cleared", value: savedVal, targetValue: targetVal, unit,
          completed: typeof saved.completed === "boolean" ? saved.completed : false,
        },
        { summary: businessDate },
      );
    }

    if (isCancel && saved.value === null && saved.completed === false) {
      field("日期", businessDate);
      field("状态", "已恢复为未完成");
      return finish(
        join(habitName, "已取消打卡"),
        { kind: "completion", habitName, icon, color, businessDate, outcome: "cancelled" },
        { summary: businessDate },
      );
    }

    if (savedVal !== undefined) {
      field("日期", businessDate);
      field("本次记录", change);
      field("当日累计", amount);
      return finish(
        join(habitName, change, amount),
        {
          kind: "numeric", habitName, icon, color, businessDate,
          outcome: "recorded", delta, value: savedVal, targetValue: targetVal, unit,
          completed: typeof saved.completed === "boolean" ? saved.completed : undefined,
        },
        { summary: businessDate },
      );
    }

    if (facts.operation === "complete" || saved.completed === true) {
      field("日期", businessDate);
      field("状态", "已完成打卡");
      return finish(
        join(habitName, "已打卡"),
        { kind: "completion", habitName, icon, color, businessDate, outcome: "completed" },
        { summary: businessDate },
      );
    }

    const fallbackState = saved.completed === false ? "未完成" : undefined;
    field("日期", businessDate);
    field("当日累计", amount);
    field("状态", fallbackState);
    return finish(join(habitName, change, amount ?? fallbackState), undefined, { summary: businessDate });
  }

  switch (facts.mode) {
    case "list": {
      const items = Array.isArray(data.habits)
        ? data.habits.map(parseHabitItem).filter((item): item is HabitReceiptItem => !!item)
        : [];
      const hasList = Array.isArray(data.habits);
      const summaryText = hasList ? (items.length ? `${items.length} 项` : "暂无习惯") : undefined;
      field("日期", businessDate);
      field("习惯列表", items.map(habitDescription).filter(Boolean).join("\n"));
      if (data.more === true) field("查询范围", "还有其他结果，当前仅显示服务端返回的习惯。");
      return finish(
        join("查询习惯", summaryText),
        { kind: "query_list", businessDate, items, more: data.more === true },
        { summary: businessDate },
      );
    }
    case "cumulative": {
      const habitObj = object(data.habit);
      const habitMeta = parseHabitItem(habitObj);
      const stats = object(data.stats), rate = number(stats.planned_completion_rate);
      const asOf = date(facts.as_of);
      const habitName = name ?? habitMeta?.name ?? "查询习惯";
      field("截至业务日期", asOf);
      field("习惯定义", habitDescription(habitMeta));
      for (const [key, label] of [["completed_days", "累计完成天数"], ["current_streak", "当前连续天数"],
        ["longest_streak", "最长连续天数"], ["planned_days", "计划天数"], ["completed_planned_days", "已完成的计划天数"]]) {
        field(label, number(stats[key]));
      }
      field("计划完成率", rate === undefined ? undefined : `${formatHabitReceiptNumber(Math.round(rate * 1000) / 10)}%`);
      return finish(
        join(habitName, "累计统计"),
        {
          kind: "query_cumulative",
          habitName,
          icon: pickIcon(facts, habitObj),
          color: pickColor(facts, habitObj),
          asOf,
          habitMeta,
          stats: {
            completedDays: number(stats.completed_days),
            currentStreak: number(stats.current_streak),
            longestStreak: number(stats.longest_streak),
            plannedDays: number(stats.planned_days),
            completedPlannedDays: number(stats.completed_planned_days),
            completionRate: rate === undefined ? undefined : Math.round(rate * 1000) / 10,
          },
        },
        { summary: asOf },
      );
    }
    case "day": {
      const dayObj = object(data.day), habitObj = object(data.habit);
      const entry = parseDayEntry(dayObj, unit);
      const detail = entry.date ? dayDescription(entry) : undefined;
      const habitName = name ?? string(habitObj.name) ?? "查询打卡记录";
      field("日期", entry.date);
      field("记录", detail);
      return finish(
        join(habitName, entry.date, detail),
        {
          kind: "query_day",
          habitName,
          icon: pickIcon(facts, habitObj),
          color: pickColor(facts, habitObj),
          day: entry,
        },
      );
    }
    case "recorded_days": {
      const startDate = date(facts.start_date), endDate = date(facts.end_date);
      const habitObj = object(data.habit);
      const days = Array.isArray(data.days) ? data.days.map(item => parseDayEntry(object(item), unit)) : [];
      const habitName = name ?? string(habitObj.name) ?? "查询打卡记录";
      const rangeText = startDate && endDate ? `${startDate} 至 ${endDate}` : undefined;
      field("查询区间", rangeText);
      field("实际记录", days.map(entry => join(entry.date, dayDescription(entry))).join("\n"));
      return finish(
        join(habitName, rangeText, Array.isArray(data.days) ? `${days.length} 条实际记录` : undefined),
        {
          kind: "query_range",
          habitName,
          icon: pickIcon(facts, habitObj),
          color: pickColor(facts, habitObj),
          startDate,
          endDate,
          days,
        },
      );
    }
    default:
      return finish(record.title);
  }
}
