import { useEffect, useRef, useState } from "react";
import { endOfMonth, startOfMonth } from "date-fns";
import { LoaderCircle, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader, PageHeaderAction } from "@/components/ui/page-header";
import { PageScrollArea } from "@/components/ui/page-scroll-area";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useToast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api";
import {
  createMenstrualPeriod, deleteMenstrualDay, deleteMenstrualPeriod, menstrualDayWriteError, menstrualErrorCode,
  menstrualWriteError, patchMenstrualPeriod, putMenstrualDay, type DailyPut, type DailyRecord, type NextStartPrediction, type Period,
} from "@/domain/menstrual/menstrual-client";
import { focusMenstrualCalendar, MenstrualCalendar } from "./MenstrualCalendar";
import { MenstrualDailySheet, type DailyEditorTarget } from "./MenstrualDailySheet";
import { DailyRecordAction, MenstrualDateDetail, type EditMenstrualDay } from "./MenstrualDateDetail";
import { PeriodActions, PeriodDeleteDialog, PeriodRangeControls } from "./MenstrualPeriodActions";
import {
  clearDraftEnd, endCandidates, periodDraft, pickRangeDate, rangeWrite, restoreDraftEnd, selectDraftEndpoint,
  type PeriodDraft, type RangeEndpoint,
} from "./menstrual-period-edit";
import { calendarDate, dateKey, mayHaveDailyRecord, nextStartNote, periodsForDays, projectMenstrualDay, shortDate, type MenstrualDay } from "./menstrual-calendar";
import { useMenstrualReads } from "./useMenstrualReads";

function Loading({ children }: { readonly children: string }) {
  return <p className="flex items-center gap-2 text-sm text-muted-strong" role="status">
    <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />{children}
  </p>;
}

function ReadError({ title, message, retry, label }: {
  readonly title: string; readonly message: string; readonly retry: () => void; readonly label: string;
}) {
  return <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
    <p role="alert" className="min-w-0 text-muted-strong">{title}。{message}</p>
    <Button variant="soft-primary" size="compact" onClick={retry}>{label}</Button>
  </div>;
}

function PredictionSummary({ next, today }: { readonly next: NextStartPrediction; readonly today: string }) {
  const note = nextStartNote(next);
  const start = next.range_start_date, end = next.range_end_date;
  return <>
    {next.center_date && <p className="mt-0.5 text-2xl leading-8 font-semibold text-foreground">
      {shortDate(next.center_date, today)}
    </p>}
    {start && end && <p className="text-sm text-muted-strong">参考范围 {shortDate(start, today)} – {shortDate(end, start)}</p>}
    {note && <p className="text-xs leading-5 text-muted-strong">{note}</p>}
  </>;
}

export function MenstrualView({ onBack }: { readonly onBack: () => void }) {
  const [today] = useState(() => dateKey(new Date()));
  const [month, setMonth] = useState(() => startOfMonth(calendarDate(today)));
  const [selected, setSelected] = useState(today);
  const [draft, setDraft] = useState<PeriodDraft | null>(null);
  const [editingDay, setEditingDay] = useState<DailyEditorTarget | null>(null);
  const dailyTrigger = useRef<HTMLButtonElement>(null);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [writeError, setWriteError] = useState<string | null>(null);
  const write = useRef<AbortController | null>(null);
  const beforeEdit = useRef(month);
  const calendarGrid = useRef<HTMLDivElement>(null);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const toast = useToast("menstrual");
  const reads = useMenstrualReads(today, month, selected);

  useEffect(() => () => {
    const request = write.current;
    write.current = null;
    request?.abort();
  }, []);
  useEffect(() => {
    if (!reads.expired) return;
    const request = write.current;
    write.current = null;
    request?.abort();
    setDraft(null);
    setEditingDay(null);
    setDeleting(false);
    setWriteError(null);
    setBusy(false);
  }, [reads.expired]);

  async function runWrite<T>(
    task: (signal: AbortSignal) => Promise<T>,
    onSaved: (saved: T) => void,
    onError: (error: unknown) => string,
    success: string,
  ): Promise<boolean> {
    if (write.current || !reads.sessionAvailable()) return false;
    const controller = new AbortController();
    write.current = controller;
    setBusy(true);
    setWriteError(null);
    try {
      const saved = await task(controller.signal);
      if (write.current !== controller || !reads.sessionAvailable()) return false;
      onSaved(saved);
      toast.show({ type: "success", text: success });
      return true;
    } catch (error) {
      if (write.current !== controller || !reads.sessionAvailable()) return false;
      if (error instanceof ApiError && error.status === 401) reads.expireSession();
      else setWriteError(onError(error));
      return false;
    } finally {
      if (write.current === controller) {
        write.current = null;
        setBusy(false);
      }
    }
  }

  function submit(
    task: (signal: AbortSignal) => Promise<Period | void>,
    success: string,
    id?: string,
    onSaved?: (period: Period | void) => void,
  ) {
    return runWrite(task, saved => {
      if (saved) reads.refreshAfterWrite(saved.id, saved);
      else reads.refreshAfterWrite(id, undefined, true);
      onSaved?.(saved);
    }, error => {
      if (error instanceof ApiError) {
        if (error.status === 404 && menstrualErrorCode(error) === "period_not_found") {
          reads.refreshAfterWrite(id, undefined, true);
          setDraft(null);
          setDeleting(false);
        }
        if (error.code === "NETWORK_ERROR" || error.code === "TIMEOUT") reads.refreshAfterWrite(id);
      }
      return menstrualWriteError(error);
    }, success);
  }

  function closeDaily() {
    setEditingDay(null);
    setWriteError(null);
  }

  function saveDaily(values: DailyPut) {
    if (!editingDay || write.current) return;
    const { id, date, initial } = editingDay;
    const clear = values.flow === null && values.symptom_status === "unrecorded";
    const current = reads.days.get(id);
    if (clear && !initial && !current?.data?.some(row => row.date === date)) {
      if (!current?.data) {
        if (current?.error) reads.refreshDaysFor(id);
        setWriteError("正在核对当天记录，请稍后再保存。");
      } else closeDaily();
      return;
    }
    void runWrite<DailyRecord | void>(
      signal => clear ? deleteMenstrualDay(id, date, signal) : putMenstrualDay(id, date, values, signal),
      saved => {
        reads.applyDailyRecord(id, date, saved || undefined);
        closeDaily();
      }, error => {
        if (error instanceof ApiError) {
          if (error.status === 409 || error.status === 404) reads.retryPeriods();
          if (error.code === "NETWORK_ERROR" || error.code === "TIMEOUT") reads.refreshDaysFor(id);
        }
        return menstrualDayWriteError(error);
      }, clear ? "已清除当天记录" : "已保存当天记录");
  }

  function openDraft(period?: Period) {
    beforeEdit.current = month;
    setWriteError(null);
    setDraft(periodDraft(selected, period));
  }

  function selectDate(date: string) {
    if (!draft) {
      if (selected !== date) setWriteError(null);
      setSelected(date);
    } else if (!write.current) {
      setWriteError(null);
      setDraft(pickRangeDate(draft, date));
    }
  }

  function selectEndpoint(endpoint: RangeEndpoint) {
    if (!draft || write.current) return;
    setWriteError(null);
    setDraft(selectDraftEndpoint(draft, endpoint));
    focusMenstrualCalendar(calendarGrid.current, draft[endpoint]);
  }

  function saveRange() {
    const change = draft && rangeWrite(draft);
    if (!change) return;
    void submit(
      signal => change.kind === "create" ? createMenstrualPeriod(change.body, signal) : patchMenstrualPeriod(change.id, change.body, signal),
      change.kind === "create" ? "已补录经期" : "已保存经期范围",
      change.kind === "patch" ? change.id : undefined,
      saved => {
        if (saved && !mayHaveDailyRecord(saved, selected)) setSelected(saved.start_date);
        setDraft(null);
      },
    );
  }
  const periods = reads.periods?.data ?? [];
  const overview = reads.overview?.data;
  const next = overview?.next_start_prediction ?? null;
  const dailyByDate = new Map<string, DailyRecord[]>();
  for (const { data } of reads.days.values()) {
    for (const row of data ?? []) {
      const rows = dailyByDate.get(row.date);
      if (rows) rows.push(row);
      else dailyByDate.set(row.date, [row]);
    }
  }
  const projected = new Map<string, MenstrualDay>();
  function describeDay(date: string) {
    const cached = projected.get(date);
    if (cached) return cached;
    const projection = projectMenstrualDay(date, periods, dailyByDate.get(date) ?? [], next, overview?.period_end_prediction ?? null);
    projected.set(date, projection);
    return projection;
  }
  const needed = periodsForDays(periods, dateKey(startOfMonth(month)), dateKey(endOfMonth(month)), selected);
  const failure = needed.map(({ id }) => reads.days.get(id)?.error).find(Boolean);
  const pending = needed.some(({ id }) => !reads.days.has(id));
  const selectedIsKnown = Boolean(reads.periods?.data) && needed.every(period =>
    !mayHaveDailyRecord(period, selected) || Boolean(reads.days.get(period.id)?.data));

  const selectedDay = describeDay(selected);
  const singleRecord = selectedDay.records.length === 1 ? selectedDay.records[0] : undefined;
  const canEditDaily = (periodId: string) => Boolean(reads.days.get(periodId)?.data);
  const openDaily: EditMenstrualDay = (period, initial, trigger) => {
    dailyTrigger.current = trigger;
    setWriteError(null);
    setEditingDay({ id: period.id, date: selected, initial,
      startLabel: singleRecord ? undefined : shortDate(period.start_date, selected) });
  };
  const deleteTarget = deleting ? draft?.original : null;
  const canBackfill = Boolean(reads.periods?.data) && !periods.some(period => period.start_date === selected);

  return <TooltipProvider>
    <main className="mx-auto flex h-full min-h-0 w-full max-w-xl flex-col overflow-hidden px-4 pb-4 pt-5 sm:px-0 sm:pb-8 sm:pt-8"
      aria-labelledby="menstrual-title">
      <PageHeader title="经期日历" titleId="menstrual-title" eyebrow="CYCLE NOTES" description="记下每次经期，慢慢了解自己的节奏。" actions={
        <Tooltip>
          <TooltipTrigger render={<PageHeaderAction aria-label="返回桌面" onClick={onBack} />}><X aria-hidden="true" /></TooltipTrigger>
          <TooltipContent>返回桌面</TooltipContent>
        </Tooltip>
      } />
      <PageScrollArea label="经期日历页面内容" topLabel="回到经期日历顶部" className="mt-3 sm:mt-4" contentClassName="space-y-3 sm:space-y-4">
        {reads.expired ? <section className="mist-glass rounded-[24px] px-4 py-3">
          <ReadError title="登录状态不可用" message="请登录后重新读取。" retry={reads.retrySession} label="重新读取" />
        </section> : <>
          <section className="mist-glass space-y-0.5 rounded-[24px] px-4 py-3 sm:px-5" aria-labelledby="menstrual-forecast-title">
            <h2 id="menstrual-forecast-title" className="text-sm font-medium text-muted-strong">下次经期预计</h2>
            {next && <PredictionSummary next={next} today={today} />}
            {!reads.overview && <Loading>正在读取预测</Loading>}
            {reads.overview?.error && <ReadError title="预测读取失败" message={reads.overview.error} retry={reads.retryOverview} label="重试预测" />}
          </section>
          <section className="mist-glass-strong mist-paper rounded-[24px] px-3 py-3 sm:px-5" aria-label="月历与日期详情">
            <MenstrualCalendar gridRef={calendarGrid} today={today} month={month} selected={selected} draft={draft} busy={busy}
              onMonthChange={setMonth} onSelect={selectDate} describeDay={describeDay} />
            {draft ? <PeriodRangeControls draft={draft} today={today} busy={busy} deleting={deleting} menuTrigger={menuTrigger}
              onEndpoint={selectEndpoint}
              onClearEnd={() => { setDraft(clearDraftEnd(draft)); setWriteError(null); }}
              onRestoreEnd={() => { setDraft(restoreDraftEnd(draft)); setWriteError(null); }}
              onSave={saveRange} onCancel={() => { setDraft(null); setMonth(beforeEdit.current); setWriteError(null); }}
              onDelete={() => { setDeleting(true); setWriteError(null); }} /> : <div className="px-1">
              <MenstrualDateDetail date={selected} today={today} day={selectedDay} next={next} empty={selectedIsKnown} busy={busy}
                canEditDaily={canEditDaily} onEditDaily={openDaily} onAdjust={openDraft} />
              <PeriodActions key={selected} singlePeriod={singleRecord?.period}
                dailyAction={singleRecord && canEditDaily(singleRecord.period.id) && <DailyRecordAction period={singleRecord.period}
                  daily={singleRecord.daily} busy={busy} onEdit={openDaily} />}
                onAdjust={openDraft} candidates={endCandidates(periods, selected)} canBackfill={canBackfill}
                canStart={canBackfill && !selectedDay.records.length} busy={busy}
                onStart={() => void submit(signal => createMenstrualPeriod({ start_date: selected }, signal), "已记录经期开始")}
                onBackfill={() => openDraft()}
                onEnd={period => submit(signal => patchMenstrualPeriod(period.id, { actual_end_date: selected }, signal), "已记录实际结束日", period.id)} />
            </div>}
            <div className="px-1">
              <div className="empty:hidden mt-2 space-y-1.5">
                {busy && !draft && !editingDay && <Loading>正在提交经期记录</Loading>}
                {writeError && !deleting && !editingDay && <p className="text-sm text-destructive" role="alert">{writeError}</p>}
                {(!reads.periods || reads.periodsRefreshing) && <Loading>正在读取经期记录</Loading>}
                {reads.periods?.error && <ReadError title="经期读取失败" message={reads.periods.error} retry={reads.retryPeriods} label="重试经期记录" />}
                {failure && <ReadError title="部分每日记录读取失败" message={failure} retry={reads.retryDays} label="重试每日明细" />}
                {pending && <Loading>正在读取每日明细</Loading>}
              </div>
            </div>
          </section>
        </>}
      </PageScrollArea>
      {!reads.expired && editingDay && <MenstrualDailySheet target={editingDay} today={today} busy={busy}
        error={writeError} trigger={dailyTrigger} onClose={closeDaily} onSave={saveDaily} />}
      {!reads.expired && deleteTarget && <PeriodDeleteDialog periodStart={deleteTarget.start_date} busy={busy} finalFocus={menuTrigger}
        error={writeError} onClose={() => { setDeleting(false); setWriteError(null); }}
        onConfirm={() => {
          void submit(signal => deleteMenstrualPeriod(deleteTarget.id, signal), "已删除经期", deleteTarget.id, () => {
            setDeleting(false);
            setDraft(null);
          });
        }} />}
    </main>
  </TooltipProvider>;
}
