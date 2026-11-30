import { useState } from "react";
import { format } from "date-fns";
import { Button } from "@/components/ui/button";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import type { Period } from "@/domain/menstrual/menstrual-client";
import { calendarDate } from "./menstrual-calendar";
import { isInvertedRange, rangeWrite, type PeriodDraft, type RangeStep } from "./menstrual-period-edit";

function fullDate(date: string) {
  return format(calendarDate(date), "yyyy年M月d日");
}

export function PeriodActions({ candidates, canStart, canBackfill, busy, onStart, onBackfill, onEnd }: {
  readonly candidates: readonly Period[];
  readonly canStart: boolean;
  readonly canBackfill: boolean;
  readonly busy: boolean;
  readonly onStart: () => void;
  readonly onBackfill: () => void;
  readonly onEnd: (period: Period) => Promise<boolean>;
}) {
  const [choosing, setChoosing] = useState(false);
  const onlyCandidate = candidates.length === 1 ? candidates[0] : undefined;
  if (!canStart && !canBackfill && !candidates.length) return null;
  function end() {
    if (onlyCandidate) void onEnd(onlyCandidate);
    else setChoosing(current => !current);
  }
  return <div className="space-y-2 pt-2" data-toast-obstacle="true">
    <div className="flex flex-wrap items-center gap-2">
      {canStart && <Button size="compact" disabled={busy} onClick={onStart}>月经来了</Button>}
      {candidates.length > 0 && <>
        <Button variant="soft-primary" size="compact" disabled={busy} onClick={end}
          aria-describedby={onlyCandidate ? "menstrual-end-candidate" : undefined}
          aria-expanded={onlyCandidate ? undefined : choosing}
          aria-controls={choosing && !onlyCandidate ? "menstrual-end-candidates" : undefined}>月经结束了</Button>
        {onlyCandidate && <span id="menstrual-end-candidate" className="text-xs text-muted-strong">始于 {fullDate(onlyCandidate.start_date)}</span>}
      </>}
      {canBackfill && <Button variant="ghost" size="compact" disabled={busy} onClick={onBackfill}>补录完整经期</Button>}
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

export function PeriodRangeControls({ draft, busy, onStep, onClearEnd, onSave, onCancel, onDelete }: {
  readonly draft: PeriodDraft;
  readonly busy: boolean;
  readonly onStep: (step: RangeStep) => void;
  readonly onClearEnd: () => void;
  readonly onSave: () => void;
  readonly onCancel: () => void;
  readonly onDelete: () => void;
}) {
  const hint = draft.step === "start" ? "请在月历上选择开始日期。"
    : draft.step === "end" ? draft.original ? "请选择结束日期，也可以保留当前值。" : "请在月历上选择结束日期。"
      : "可以保存，也可以重新选择日期。";
  return <section className="mt-3 space-y-2 border-t border-border px-1 pt-3" aria-labelledby="menstrual-range-title">
    <h3 id="menstrual-range-title" className="text-sm font-semibold">{draft.original ? "调整经期范围" : "补录完整经期"}</h3>
    <p className="text-sm text-primary-ink" aria-live="polite">{hint}</p>
    <dl className="flex flex-wrap gap-x-5 gap-y-1 text-sm" aria-label="范围草稿">
      <div><dt className="text-xs text-muted-strong">草稿开始日</dt><dd>{fullDate(draft.start)}</dd></div>
      <div><dt className="text-xs text-muted-strong">草稿结束日</dt><dd>{draft.end ? fullDate(draft.end) : "未填写"}</dd></div>
    </dl>
    {isInvertedRange(draft) && <p className="text-sm text-destructive" role="alert">结束日期不能早于开始日期。</p>}
    <div className="flex flex-wrap gap-1">
      {draft.step !== "start" && <Button variant="ghost" size="compact" disabled={busy} onClick={() => onStep("start")}>重新选开始日</Button>}
      {draft.step === "complete" && <Button variant="ghost" size="compact" disabled={busy} onClick={() => onStep("end")}>重新选结束日</Button>}
      {draft.original && draft.end && <Button variant="ghost" size="compact" disabled={busy} onClick={onClearEnd}>清除结束日期</Button>}
    </div>
    <div className="flex flex-wrap items-center gap-2" data-toast-obstacle="true">
      <Button size="compact" disabled={!rangeWrite(draft)} loading={busy} onClick={onSave}>保存范围</Button>
      <Button variant="outline" size="compact" disabled={busy} onClick={onCancel}>取消调整</Button>
      {draft.original && <Button className="ml-auto text-destructive" variant="ghost" size="compact" disabled={busy} onClick={onDelete}>删除经期</Button>}
    </div>
  </section>;
}

export function PeriodDeleteDialog({ periodStart, busy, error, onClose, onConfirm }: {
  readonly periodStart: string;
  readonly busy: boolean;
  readonly error: string | null;
  readonly onClose: () => void;
  readonly onConfirm: () => void;
}) {
  return <AlertDialog open onOpenChange={(open, details) => {
    if (open) return;
    if (busy) details.cancel();
    else onClose();
  }}>
    <AlertDialogContent>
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
