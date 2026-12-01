import { useRef, useState, type RefObject } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { DailyFlow, DailyPut, DailyRecord, DailySymptom } from "@/domain/menstrual/menstrual-client";
import { shortDate } from "./menstrual-calendar";
import { dailyFlows, dailySymptoms, flowLabels, symptomLabels } from "./menstrual-daily-options";

export interface DailyEditorTarget {
  readonly id: string;
  readonly date: string;
  readonly startLabel?: string;
  readonly initial?: DailyRecord;
}

const empty: DailyPut = { flow: null, symptom_status: "unrecorded", symptoms: null };

export function MenstrualDailySheet({ target, today, busy, error, trigger, onClose, onSave }: {
  readonly target: DailyEditorTarget;
  readonly today: string;
  readonly busy: boolean;
  readonly error: string | null;
  readonly trigger: RefObject<HTMLButtonElement | null>;
  readonly onClose: () => void;
  readonly onSave: (values: DailyPut) => void;
}) {
  const [values, setValues] = useState<DailyPut>(() => {
    if (!target.initial) return empty;
    const { flow, symptom_status, symptoms } = target.initial;
    return { flow, symptom_status, symptoms };
  });
  const title = useRef<HTMLHeadingElement>(null);

  function toggleFlow(flow: DailyFlow) {
    setValues(current => ({ ...current, flow: current.flow === flow ? null : flow }));
  }

  function toggleSymptom(code: DailySymptom) {
    setValues(current => {
      const selected = current.symptoms ?? [];
      const symptoms = selected.includes(code) ? selected.filter(item => item !== code) : [...selected, code];
      return { ...current, symptom_status: symptoms.length ? "recorded" : "unrecorded", symptoms: symptoms.length ? symptoms : null };
    });
  }

  function toggleNone() {
    setValues(current => ({ ...current, symptom_status: current.symptom_status === "none" ? "unrecorded" : "none", symptoms: null }));
  }

  return <Sheet open onOpenChange={(open, details) => {
    if (open) return;
    if (busy) details.cancel();
    else onClose();
  }}>
    <SheetContent side="bottom" aria-modal="true" showCloseButton={false} initialFocus={title}
      finalFocus={trigger}
      className="mx-auto max-h-[calc(100dvh-max(1rem,env(safe-area-inset-top)))] w-full max-w-lg gap-0 overflow-hidden rounded-t-[28px] motion-reduce:transition-none">
      <SheetHeader className="relative shrink-0 px-4 py-4 pr-16 sm:px-6">
        <SheetTitle ref={title} tabIndex={-1} className="font-sans text-lg font-semibold focus-visible:outline-none!">
          {target.initial ? "编辑当天记录" : "记录当天状态"}
        </SheetTitle>
        <SheetDescription className="text-xs text-muted-strong">
          <time dateTime={target.date}>{shortDate(target.date, today)}</time>
          {target.startLabel && ` · ${target.startLabel}开始的经期`}
        </SheetDescription>
        <Tooltip>
          <TooltipTrigger render={<SheetClose render={<Button variant="ghost" size="icon" disabled={busy}
            className="absolute right-3 top-3 size-11" aria-label="关闭每日记录" />} />}><X aria-hidden="true" /></TooltipTrigger>
          <TooltipContent>关闭每日记录</TooltipContent>
        </Tooltip>
      </SheetHeader>
      <form className="flex min-h-0 flex-col" onSubmit={event => { event.preventDefault(); if (!busy) onSave(values); }}>
        <div className="scrollbar-none min-h-0 space-y-4 overflow-y-auto overscroll-contain px-4 pb-3 sm:px-6"
          role="region" aria-label="每日记录选项" tabIndex={0}>
          <fieldset className="space-y-2" disabled={busy}>
            <legend className="mb-2 text-sm font-semibold text-foreground">经血流量</legend>
            <div className="grid grid-cols-4 gap-2">
              {dailyFlows.map(flow => <Button key={flow} type="button" size="compact" onClick={() => toggleFlow(flow)}
                variant={values.flow === flow ? "soft-primary" : "outline"} aria-pressed={values.flow === flow}
                className="min-h-11 px-1">{flowLabels[flow]}</Button>)}
            </div>
          </fieldset>
          <fieldset disabled={busy}>
            <legend className="mb-2 text-sm font-semibold text-foreground">身体感受</legend>
            <div className="grid grid-cols-3 gap-2">
              {dailySymptoms.map(code => {
                const active = values.symptoms?.includes(code) ?? false;
                return <Button key={code} type="button" size="compact" onClick={() => toggleSymptom(code)}
                  variant={active ? "soft-primary" : "outline"} aria-pressed={active}
                  className="min-h-11 whitespace-normal px-1 leading-tight">{symptomLabels[code]}</Button>;
              })}
            </div>
            <Button type="button" size="compact" className="mt-2 min-h-11 w-full" onClick={toggleNone}
              variant={values.symptom_status === "none" ? "soft-primary" : "outline"}
              aria-pressed={values.symptom_status === "none"}>今天没有不适</Button>
          </fieldset>
        </div>
        <SheetFooter className="grid shrink-0 grid-cols-2 gap-2 border-t border-border px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:px-6">
          {error && <p className="col-span-2 text-sm text-destructive" role="alert">{error}</p>}
          <SheetClose render={<Button type="button" variant="outline" className="min-h-11" disabled={busy} />}>取消</SheetClose>
          <Button type="submit" className="min-h-11" loading={busy}>保存</Button>
        </SheetFooter>
      </form>
    </SheetContent>
  </Sheet>;
}
