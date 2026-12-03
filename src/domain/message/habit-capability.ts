import type { CapabilityField, CapabilityRecord } from "./capability-types";

const titles = { HABIT_QUERY: "查询打卡数据", HABIT_WRITE: "代为打卡", HABIT_CANCEL: "取消打卡" } as const;
type HabitCapability = keyof typeof titles;
export function isHabitCapability(value: string): value is HabitCapability {
  return Object.prototype.hasOwnProperty.call(titles, value);
}

const object = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
const string = (value: unknown) => typeof value === "string" && value.trim() ? value : undefined;
const number = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? value : undefined;
const date = (value: unknown) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined;
const join = (...pieces: Array<string | undefined>) => pieces.filter(Boolean).join(" · ");
const quantity = (value: number, unit?: string) => unit ? `${value} ${unit}` : String(value);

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

function habitDescription(value: unknown) {
  const habit = object(value), name = string(habit.name);
  if (!name) return undefined;
  const rule = object(habit.rule), pending = object(habit.pending_rule), unit = string(habit.unit);
  const ruleText = (data: Record<string, unknown>) => {
    const target = number(data.target_value);
    const weekdays = Array.isArray(data.weekdays) ? data.weekdays.flatMap(day =>
      Number.isInteger(day) && day >= 1 && day <= 7 ? [`周${"一二三四五六日"[day - 1]}`] : [],
    ) : [];
    const frequency = data.weekdays === null ? "每天" : weekdays.length ? weekdays.join("、") : undefined;
    return join(frequency, target === undefined ? undefined : `目标 ${quantity(target, unit)}`);
  };
  const next = date(pending.effective_from);
  return join(name, habit.type === "numeric" ? "数值型" : habit.type === "completion" ? "完成型" : undefined,
    habit.archived === true ? "已归档" : undefined, date(habit.start_date) && `开始于 ${habit.start_date}`,
    ruleText(rule) || undefined, next && `待生效 ${next} ${ruleText(pending)}`.trim());
}

function actualValue(record: Record<string, unknown>, unit?: string) {
  const value = number(record.value), target = number(record.target_value);
  if (value === undefined) return undefined;
  return target === undefined ? quantity(value, unit) : `${value}/${quantity(target, unit)}`;
}

function dayDescription(day: Record<string, unknown>, unit?: string) {
  const record = object(day.record);
  const amount = actualValue(record, unit);
  const state = record.completed === true ? "已完成" : record.completed === false ? (amount ? "未达标" : "未完成") : "未记录";
  const schedule = day.availability === "before_start" ? "尚未开始" : day.availability === "archived" ? "已归档" :
    day.planned === false ? "非计划日" : undefined;
  return join(amount, state, schedule);
}

export function projectHabitCapability(record: CapabilityRecord, value: unknown): CapabilityRecord {
  if (!isHabitCapability(record.capability)) return record;
  const facts = object(value), data = detailsField(record.fields);
  const name = string(facts.habit_name), businessDate = date(facts.business_date), unit = string(facts.unit);
  const fields: CapabilityField[] = [];
  const field = (label: string, text?: string | number) => {
    if (text !== undefined && text !== "") fields.push({ label, text: String(text) });
  };
  const finish = (title: string, status = record.status): CapabilityRecord => ({
    ...record, title, status, fields, summary: undefined, preview: undefined, previewLines: undefined,
  });

  if (facts.replayed === true) {
    field("业务日期", businessDate);
    field("已保存记录", actualValue(object(facts.record), unit));
    return finish(join(name, "本次未重复执行", businessDate), "skipped");
  }
  if (record.status !== "success") {
    const code = string(facts.error_code);
    const reason = code && Object.prototype.hasOwnProperty.call(errorLabels, code) ? errorLabels[code] : undefined;
    field("原因", reason);
    if (code && /^[a-z_]+$/.test(code)) field("服务端代码", code);
    if (Array.isArray(data.candidates)) field("同名候选", data.candidates.map(habitDescription).filter(Boolean).join("\n"));
    if (data.more === true) field("查询范围", "还有其他候选。");
    return finish(join(name ?? titles[record.capability], reason, businessDate));
  }

  if (record.capability !== "HABIT_QUERY") {
    const saved = object(facts.record), delta = number(facts.delta), amount = actualValue(saved, unit);
    const change = delta === undefined ? undefined : `${delta > 0 ? "+" : ""}${quantity(delta, unit)}`;
    const completion = saved.completed === true ? "已完成" : saved.completed === false ? (amount ? "未达标" : "未完成") : undefined;
    const cancel = facts.operation === "cancel_day" ? number(saved.value) === 0 ? "已清零" :
      saved.value === null && saved.completed === false ? "已取消打卡" : undefined : undefined;
    field("习惯", name);
    field("业务日期", businessDate);
    field("操作", cancel ?? (facts.operation === "complete" ? "完成打卡" : facts.operation === "adjust_value" ? "调整数值" : undefined));
    field("本次变动", change);
    field("当日累计", amount);
    field("完成状态", completion);
    return finish(join(name ?? titles[record.capability], change, cancel ?? amount ?? completion, businessDate));
  }

  switch (facts.mode) {
    case "list": {
      const habits = Array.isArray(data.habits) ? data.habits.map(habitDescription).filter(Boolean) : undefined;
      const summary = habits ? (habits.length ? `${habits.length} 项` : "暂无习惯") : undefined;
      field("业务日期", businessDate);
      field("习惯列表", habits?.join("\n"));
      if (data.more === true) field("查询范围", "还有其他结果，当前仅显示服务端返回的习惯。");
      return finish(join("查询习惯", summary));
    }
    case "cumulative": {
      const stats = object(data.stats), rate = number(stats.planned_completion_rate);
      field("截至业务日期", date(facts.as_of));
      field("习惯定义", habitDescription(data.habit));
      for (const [key, label] of [["completed_days", "累计完成天数"], ["current_streak", "当前连续天数"],
        ["longest_streak", "最长连续天数"], ["planned_days", "计划天数"], ["completed_planned_days", "已完成的计划天数"]]) {
        field(label, number(stats[key]));
      }
      field("计划完成率", rate === undefined ? undefined : `${Math.round(rate * 1000) / 10}%`);
      return finish(join(name ?? "查询习惯", "累计统计"));
    }
    case "day": {
      const day = object(data.day), targetDate = date(day.date);
      const detail = targetDate ? dayDescription(day, unit) : undefined;
      field("习惯", name);
      field("业务日期", targetDate);
      field("记录", detail);
      return finish(join(name ?? "查询打卡记录", targetDate, detail));
    }
    case "recorded_days": {
      const start = date(facts.start_date), end = date(facts.end_date);
      const days = Array.isArray(data.days) ? data.days.map(object) : undefined;
      field("习惯", name);
      field("查询区间", start && end ? `${start} 至 ${end}` : undefined);
      field("返回范围", "仅显示实际存在的记录。");
      field("实际记录", days?.map(day => join(date(day.date), dayDescription(day, unit))).join("\n"));
      return finish(join(name ?? "查询打卡记录", start && end ? `${start} 至 ${end}` : undefined,
        days && `${days.length} 条实际记录`));
    }
    default:
      return finish(record.title);
  }
}
