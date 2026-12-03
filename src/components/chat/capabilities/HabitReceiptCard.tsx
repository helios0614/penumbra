import { AlertCircle, CheckCircle2, Circle, Clock } from "lucide-react";
import {
  formatHabitQuantity,
  formatHabitReceiptNumber,
  type HabitReceipt,
} from "@/domain/message/habit-capability";
import { HabitIcon } from "@/components/habits/habits-icons";
import { habitColorStyle } from "@/components/habits/habits-colors";
import "@/components/habits/habits.css";
import { cn } from "@/lib/utils";
import { CapabilityIcon } from "./CapabilityIcon";
import { HabitItemRow, HabitQueryReceiptBody, queryHeaderMeta } from "./HabitQueryReceipt";
import { SearchText } from "../search-highlight";

type StatusTone = "success" | "neutral" | "warning" | "error";

const toneClasses: Record<StatusTone, string> = {
  success: "text-success-foreground",
  neutral: "text-muted-foreground",
  warning: "text-warning-foreground",
  error: "text-destructive-foreground",
};

function HabitReceiptHeader({
  icon, capability, title, statusText, statusTone,
}: {
  readonly icon?: string;
  readonly capability: string;
  readonly title: string;
  readonly statusText: string;
  readonly statusTone: StatusTone;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2">
        {icon ? (
          <HabitIcon icon={icon} className="size-4 shrink-0 habit-ink-text" />
        ) : (
          <CapabilityIcon capability={capability} className="size-4 shrink-0 habit-ink-text" />
        )}
        <span className="min-w-0 truncate text-sm font-semibold leading-5 text-foreground">
          <SearchText text={title} />
        </span>
      </div>
      <span className={cn("shrink-0 text-xs font-medium leading-5", toneClasses[statusTone])}>
        <SearchText text={statusText} />
      </span>
    </div>
  );
}

export function HabitInfoRow({
  label, value, emphasized = false,
}: {
  readonly label: string;
  readonly value: string;
  readonly emphasized?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-[13px] leading-5">
      <dt className="shrink-0 text-muted-foreground">{label}</dt>
      <dd className={cn("min-w-0 text-right tabular-nums break-words [overflow-wrap:anywhere]", emphasized ? "font-medium text-foreground" : "text-muted-strong")}>
        <SearchText text={value} />
      </dd>
    </div>
  );
}

function HabitReceiptNotices({ notices }: { readonly notices: readonly string[] }) {
  if (notices.length === 0) return null;
  return (
    <div className="mt-3 space-y-1 border-t border-border/60 pt-2 text-[11px] leading-4 text-muted-foreground">
      {notices.map((notice, index) => (
        <p key={index}><SearchText text={notice} /></p>
      ))}
    </div>
  );
}

export function HabitReceiptCard({
  receipt, capability, notices = [],
}: {
  readonly receipt: HabitReceipt;
  readonly capability: string;
  readonly notices?: readonly string[];
}) {
  // Dynamic CSS custom properties are only injected when the backend receipt explicitly provides a hex color.
  const scopeColor = "color" in receipt ? receipt.color : undefined;
  const scopeStyle = scopeColor ? habitColorStyle(scopeColor) : undefined;

  if (receipt.kind === "numeric") {
    const isCleared = receipt.outcome === "cleared";
    const deltaText = isCleared
      ? "已清零"
      : receipt.delta !== undefined
        ? `${receipt.delta > 0 ? "+" : ""}${formatHabitQuantity(receipt.delta, receipt.unit)}`
        : undefined;
    const progressPercent = receipt.targetValue && receipt.targetValue > 0
      ? Math.min(100, Math.max(0, Math.round((receipt.value / receipt.targetValue) * 1000) / 10))
      : null;

    return (
      <div className="habit-scope" style={scopeStyle}>
        <HabitReceiptHeader
          icon={receipt.icon} capability={capability} title={receipt.habitName}
          statusText={isCleared ? "取消成功" : "记录成功"} statusTone={isCleared ? "neutral" : "success"}
        />
        <dl className="mt-3 space-y-2">
          {receipt.businessDate && <HabitInfoRow label="日期" value={receipt.businessDate} />}
          {deltaText && <HabitInfoRow label="本次记录" value={deltaText} emphasized={!isCleared} />}
          <div className="flex items-baseline justify-between gap-3 text-[13px] leading-5">
            <dt className="shrink-0 text-muted-foreground">当日累计</dt>
            <dd className="min-w-0 text-right tabular-nums">
              <span className={cn("text-[17px] font-semibold leading-none", isCleared ? "text-muted-strong" : "habit-ink-text")}>
                <SearchText text={formatHabitReceiptNumber(receipt.value)} />
              </span>
              {receipt.targetValue !== undefined ? (
                <span className="text-xs font-normal text-muted-foreground">
                  {" / "}<SearchText text={formatHabitQuantity(receipt.targetValue, receipt.unit)} />
                </span>
              ) : receipt.unit ? (
                <span className="text-xs font-normal text-muted-foreground">
                  {" "}<SearchText text={receipt.unit} />
                </span>
              ) : null}
            </dd>
          </div>
        </dl>
        {progressPercent !== null && receipt.targetValue !== undefined && (
          <div
            className="habit-receipt-track mt-3 h-1.5 w-full overflow-hidden rounded-full"
            role="progressbar" aria-label={`${receipt.habitName}当日累计进度`}
            aria-valuemin={0} aria-valuemax={receipt.targetValue} aria-valuenow={receipt.value}
          >
            {/* Dynamic progress percentage derived from server receipt value / target_value. */}
            <div className="habit-receipt-fill h-full rounded-full" style={{ width: `${progressPercent}%` }} />
          </div>
        )}
        <HabitReceiptNotices notices={notices} />
      </div>
    );
  }

  if (receipt.kind === "completion") {
    const isCompleted = receipt.outcome === "completed";
    return (
      <div className="habit-scope" style={scopeStyle}>
        <HabitReceiptHeader
          icon={receipt.icon} capability={capability} title={receipt.habitName}
          statusText={isCompleted ? "记录成功" : "取消成功"} statusTone={isCompleted ? "success" : "neutral"}
        />
        {receipt.businessDate && <dl className="mt-3 space-y-2"><HabitInfoRow label="日期" value={receipt.businessDate} /></dl>}
        <div
          className={cn(
            "mt-3 flex items-center justify-center gap-1.5 rounded-[var(--radius-control)] px-3 py-2.5 text-[13px] font-medium leading-5",
            isCompleted ? "habit-receipt-status-success" : "habit-receipt-status-neutral",
          )}
        >
          {isCompleted ? <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" /> : <Circle className="size-3.5 shrink-0" aria-hidden="true" />}
          <span>{isCompleted ? "已完成打卡" : "已恢复为未完成"}</span>
        </div>
        <HabitReceiptNotices notices={notices} />
      </div>
    );
  }

  if (receipt.kind === "replayed") {
    return (
      <div className="habit-scope" style={scopeStyle}>
        <HabitReceiptHeader icon={receipt.icon} capability={capability} title={receipt.habitName} statusText="未重复执行" statusTone="neutral" />
        <dl className="mt-3 space-y-2">
          {receipt.businessDate && <HabitInfoRow label="日期" value={receipt.businessDate} />}
          {receipt.savedText && <HabitInfoRow label="已保存记录" value={receipt.savedText} emphasized />}
        </dl>
        <p className="mt-2.5 text-xs leading-5 text-muted-foreground">该操作已记录，本次未重复提交。</p>
        <HabitReceiptNotices notices={notices} />
      </div>
    );
  }

  if (receipt.kind === "error") {
    const statusText = receipt.unconfirmed ? "结果待确认"
      : receipt.status === "timeout" ? "执行超时"
      : receipt.status === "cancelled" ? "已中断" : "执行失败";
    const statusTone: StatusTone = receipt.unconfirmed ? "warning" : receipt.status === "cancelled" ? "neutral" : "error";
    const reasonText = receipt.reason ?? (receipt.unconfirmed ? "尚未确认服务端写入结果" : "本次打卡未能完成");

    return (
      <div className="habit-scope" style={scopeStyle}>
        <HabitReceiptHeader icon={receipt.icon} capability={capability} title={receipt.habitName ?? receipt.capabilityTitle} statusText={statusText} statusTone={statusTone} />
        {receipt.businessDate && <dl className="mt-3 space-y-2"><HabitInfoRow label="日期" value={receipt.businessDate} /></dl>}
        <div
          className={cn(
            "mt-3 flex items-start gap-2 rounded-[var(--radius-control)] px-3 py-2.5 text-[13px] leading-5",
            receipt.unconfirmed ? "habit-receipt-status-warning" : "habit-receipt-status-error",
          )}
        >
          {receipt.unconfirmed ? <Clock className="mt-0.5 size-4 shrink-0" aria-hidden="true" /> : <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />}
          <span className="min-w-0 font-medium break-words [overflow-wrap:anywhere]"><SearchText text={reasonText} /></span>
        </div>
        {receipt.candidates.length > 0 && (
          <div className="mt-2.5 space-y-1.5">
            <p className="text-[11px] text-muted-foreground">同名候选</p>
            {receipt.candidates.map((item, index) => <HabitItemRow key={`${item.name}:${index}`} item={item} />)}
            {receipt.more && <p className="text-[11px] text-muted-foreground">还有其他候选。</p>}
          </div>
        )}
        {receipt.errorCode && (
          <p className="mt-2.5 text-[11px] leading-4 text-muted-foreground">代码：<SearchText text={receipt.errorCode} /></p>
        )}
        <HabitReceiptNotices notices={notices} />
      </div>
    );
  }

  const header = queryHeaderMeta(receipt);
  return (
    <div className="habit-scope" style={scopeStyle}>
      <HabitReceiptHeader icon={header.icon} capability={capability} title={header.title} statusText={header.statusText} statusTone="neutral" />
      <HabitQueryReceiptBody receipt={receipt} />
      <HabitReceiptNotices notices={notices} />
    </div>
  );
}
