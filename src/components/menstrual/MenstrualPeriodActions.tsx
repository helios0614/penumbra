import { useRef, useState, type ReactNode, type RefObject } from "react";
import { format } from "date-fns";
import { MoreHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { Period } from "@/domain/menstrual/menstrual-client";
import { cn } from "@/lib/utils";
import { calendarDate, shortDate } from "./menstrual-calendar";
import type { DeleteMenstrualPeriod } from "./MenstrualDateDetail";
import { isInvertedRange, rangeWrite, type PeriodDraft, type RangeEndpoint } from "./menstrual-period-edit";

function fullDate(date: string) {
  return format(calendarDate(date), "yyyy年M月d日");
}

export function PeriodActions({
  singlePeriod, dailyAction, hasDivider = false, candidates, canStart, canBackfill, busy, deleting = false,
  onAdjust, onDelete, onStart, onBackfill, onEnd,
}: {
  readonly singlePeriod?: Period;
  readonly dailyAction?: ReactNode;
  readonly hasDivider?: boolean;
  readonly candidates: readonly Period[];
  readonly canStart: boolean;
  readonly canBackfill: boolean;
  readonly busy: boolean;
  readonly deleting?: boolean;
  readonly onAdjust: (period: Period) => void;
  readonly onDelete: DeleteMenstrualPeriod;
  readonly onStart: () => void;
  readonly onBackfill: () => void;
  readonly onEnd: (period: Period) => Promise<boolean>;
}) {
  const [choosing, setChoosing] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const moreRef = useRef<HTMLButtonElement>(null);
  const onlyCandidate = candidates.length === 1 ? candidates[0] : undefined;
  const backfillOnly = !singlePeriod && !canStart && candidates.length === 0 && canBackfill;
  const hasMenu = Boolean(singlePeriod || (canBackfill && !backfillOnly));
  if (!singlePeriod && !canStart && !canBackfill && !candidates.length) return null;

  function end() {
    if (onlyCandidate) void onEnd(onlyCandidate);
    else setChoosing(current => !current);
  }
  function runMenuAction(action: () => void) {
    setMenuOpen(false);
    action();
  }
  const menuLabel = singlePeriod ? "更多经期操作" : "更多日期操作";

  return <div className={cn("space-y-2", hasDivider || backfillOnly ? "mt-3 border-t border-border/70 pt-2.5" : "pt-3")} data-toast-obstacle="true">
    <div className="flex flex-wrap items-center gap-2">
      {dailyAction}
      {canStart && <Button size="compact" className="min-h-9 px-3.5" disabled={busy} onClick={onStart}>月经来了</Button>}
      {candidates.length > 0 && <>
        <Button variant={dailyAction ? "outline" : "soft-primary"} size="compact" className="min-h-9 px-3.5"
          disabled={busy} onClick={end}
          aria-describedby={onlyCandidate ? "menstrual-end-candidate" : undefined}
          aria-expanded={onlyCandidate ? undefined : choosing}
          aria-controls={choosing && !onlyCandidate ? "menstrual-end-candidates" : undefined}>月经结束了</Button>
        {onlyCandidate && <span id="menstrual-end-candidate" className="text-xs text-muted-strong">始于 {fullDate(onlyCandidate.start_date)}</span>}
      </>}
      {backfillOnly && <Button type="button" variant="ghost" size="compact"
        className="-ml-2 min-h-9 px-2 text-xs text-muted-strong hover:text-foreground" disabled={busy} onClick={onBackfill}>
        补录完整经期
      </Button>}
      {hasMenu && <Popover open={menuOpen} onOpenChange={setMenuOpen}>
        <Tooltip>
          <TooltipTrigger render={<PopoverTrigger render={<Button ref={moreRef} type="button" variant="ghost" size="compact"
            className="ml-auto size-9 rounded-xl px-0 text-muted-strong hover:text-foreground"
            aria-label={menuLabel} disabled={busy} />} />}><MoreHorizontal aria-hidden="true" /></TooltipTrigger>
          <TooltipContent>{menuLabel}</TooltipContent>
        </Tooltip>
        <PopoverContent align="end" side="top" className="w-40 gap-1 p-1.5" aria-label={menuLabel}
          finalFocus={deleting ? false : moreRef}>
          {singlePeriod && <Button type="button" variant="ghost" size="compact" className="justify-start"
            onClick={() => runMenuAction(() => onAdjust(singlePeriod))}>调整经期范围</Button>}
          {canBackfill && <Button type="button" variant="ghost" size="compact" className="justify-start"
            onClick={() => runMenuAction(onBackfill)}>补录完整经期</Button>}
          {singlePeriod && <Button type="button" variant="ghost" size="compact" className="justify-start text-destructive"
            onClick={() => runMenuAction(() => onDelete(singlePeriod, moreRef.current))}>删除经期</Button>}
        </PopoverContent>
      </Popover>}
    </div>
    {choosing && candidates.length > 1 && <div id="menstrual-end-candidates" className="space-y-1 border-t border-border pt-2">
      <p className="text-sm font-medium">请选择要结束的经期</p>
      <ul className="flex flex-wrap gap-1">
        {candidates.map(period => <li key={period.id}>
          <Button variant="outline" size="compact" disabled={busy} onClick={async () => {
            if (await onEnd(period)) setChoosing(false);
          }}>{fullDate(period.start_date)}开始的经期</Button>
        </li>)}
      </ul>
    </div>}
  </div>;
}

export function PeriodRangeControls({
  draft, today, busy, deleting, menuTrigger, onEndpoint, onClearEnd, onRestoreEnd, onSave, onCancel, onDelete,
}: {
  readonly draft: PeriodDraft;
  readonly today: string;
  readonly busy: boolean;
  readonly deleting: boolean;
  readonly menuTrigger: RefObject<HTMLButtonElement | null>;
  readonly onEndpoint: (endpoint: RangeEndpoint) => void;
  readonly onClearEnd: () => void;
  readonly onRestoreEnd: () => void;
  readonly onSave: () => void;
  readonly onCancel: () => void;
  readonly onDelete: () => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const choosingStart = draft.step === "start" || draft.step === "start-only";
  const hint = choosingStart ? "请在月历上选择开始日期。"
    : draft.step === "end" ? draft.original ? "请选择结束日期，也可以保留当前值。" : "请在月历上选择结束日期。"
      : "点击日期摘要可单独重选。";

  function runMenuAction(action: () => void) {
    setMenuOpen(false);
    action();
  }

  return <section className="mt-3 space-y-2 border-t border-border px-1 pt-3" aria-labelledby="menstrual-range-title">
    <h3 id="menstrual-range-title" className="text-sm font-semibold">{draft.original ? "调整经期范围" : "补录完整经期"}</h3>
    <p className="text-sm text-muted-strong" aria-live="polite">{hint}</p>
    <div role="group" aria-label="范围草稿" className="grid grid-cols-2 gap-2">
      {([{ endpoint: "start", label: "开始日期", active: choosingStart },
        { endpoint: "end", label: "结束日期", active: draft.step === "end" }] as const).map(({ endpoint, label, active }) => {
        const date = draft[endpoint];
        return <Button key={endpoint} variant={active ? "soft-primary" : "outline"} size="compact"
          className="h-auto min-h-11 min-w-0 flex-col items-start gap-0 whitespace-normal px-2 py-1 text-left sm:px-3"
          aria-pressed={active} disabled={busy} onClick={() => onEndpoint(endpoint)}>
          <span className="text-xs font-normal text-muted-strong">{label}</span>
          {date ? <time dateTime={date}>{shortDate(date, today)}</time> : <span>未记录</span>}
        </Button>;
      })}
    </div>
    {isInvertedRange(draft) && <p className="text-sm text-destructive" role="alert">结束日期不能早于开始日期。</p>}
    <div className="flex flex-wrap items-center gap-2" data-toast-obstacle="true">
      <Button size="compact" disabled={!rangeWrite(draft)} loading={busy} onClick={onSave}>保存范围</Button>
      <Button variant="outline" size="compact" disabled={busy} onClick={onCancel}>取消调整</Button>
      {draft.original && <Popover open={menuOpen} onOpenChange={setMenuOpen}>
        <Tooltip>
          <TooltipTrigger render={<PopoverTrigger render={<Button ref={menuTrigger} variant="ghost" size="compact"
            className="ml-auto size-9 px-0" aria-label="更多经期操作" disabled={busy} />} />}>
            <MoreHorizontal aria-hidden="true" />
          </TooltipTrigger>
          <TooltipContent>更多经期操作</TooltipContent>
        </Tooltip>
        <PopoverContent align="end" side="top" className="w-44 gap-1 p-1.5" aria-label="更多经期操作"
          finalFocus={deleting ? false : menuTrigger}>
          {draft.original.actual_end_date && draft.end && <Button variant="ghost" size="compact" className="justify-start"
            onClick={() => runMenuAction(onClearEnd)}>清除结束日期</Button>}
          {draft.clearedEnd && <Button variant="ghost" size="compact" className="justify-start"
            onClick={() => runMenuAction(onRestoreEnd)}>撤销清除结束日期</Button>}
          <Button variant="ghost" size="compact" className="justify-start text-destructive"
            onClick={() => runMenuAction(onDelete)}>删除经期</Button>
        </PopoverContent>
      </Popover>}
    </div>
  </section>;
}

export function PeriodDeleteDialog({ periodStart, busy, error, finalFocus, onClose, onConfirm }: {
  readonly periodStart: string;
  readonly busy: boolean;
  readonly error: string | null;
  readonly finalFocus: RefObject<HTMLButtonElement | null>;
  readonly onClose: () => void;
  readonly onConfirm: () => void;
}) {
  return <AlertDialog open onOpenChange={(open, details) => {
    if (open) return;
    if (busy) details.cancel();
    else onClose();
  }}>
    <AlertDialogContent finalFocus={finalFocus}>
      <AlertDialogHeader>
        <AlertDialogTitle>删除这次经期？</AlertDialogTitle>
        <AlertDialogDescription>{fullDate(periodStart)}开始的经期及其每日记录都将被删除。</AlertDialogDescription>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      </AlertDialogHeader>
      <AlertDialogFooter>
        <AlertDialogCancel disabled={busy}>取消</AlertDialogCancel>
        <AlertDialogAction variant="destructive" loading={busy} onClick={onConfirm}>确认删除</AlertDialogAction>
      </AlertDialogFooter>
    </AlertDialogContent>
  </AlertDialog>;
}
