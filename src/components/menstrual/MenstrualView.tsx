import { useEffect, useRef, useState } from "react";
import { endOfMonth, isSameMonth, startOfMonth } from "date-fns";
import { PageScrollArea } from "@/components/ui/page-scroll-area";
import { TooltipProvider } from "@/components/ui/tooltip";
import { useToast } from "@/components/ui/toast";
import { ApiError } from "@/lib/api";
import {
  createMenstrualPeriod, deleteMenstrualDay, deleteMenstrualPeriod, menstrualDayWriteError, menstrualErrorCode,
  menstrualSettingsWriteError, menstrualWriteError, patchMenstrualPeriod, patchMenstrualSettings, putMenstrualDay,
  type DailyPut, type DailyRecord, type MenstrualSettingsPatch, type Period,
} from "@/domain/menstrual/menstrual-client";
import { focusMenstrualCalendar, MenstrualCalendar } from "./MenstrualCalendar";
import { MenstrualCycleDetail } from "./MenstrualCycleDetail";
import { MenstrualDailySheet, type DailyEditorTarget } from "./MenstrualDailySheet";
import { DailyRecordAction, hasDailySummary, MenstrualDateDetail, type DeleteMenstrualPeriod, type EditMenstrualDay } from "./MenstrualDateDetail";
import { MenstrualPageHeader, type MenstrualPage } from "./MenstrualPageHeader";
import { Loading, ReadError } from "./MenstrualReadFeedback";
import { MenstrualSettingsView } from "./MenstrualSettingsView";
import { MenstrualStatistics, PredictionSummary } from "./MenstrualStatistics";
import { PeriodActions, PeriodDeleteDialog, PeriodRangeControls } from "./MenstrualPeriodActions";
import {
  clearDraftEnd, endCandidates, periodDraft, pickRangeDate, rangeWrite, restoreDraftEnd, selectDraftEndpoint,
  type PeriodDraft, type RangeEndpoint,
} from "./menstrual-period-edit";
import { calendarDate, dateKey, mayHaveDailyRecord, nextPeriodRange, periodsForDays, projectMenstrualDay, shortDate, type MenstrualDay } from "./menstrual-calendar";
import { useMenstrualReads, useSyncLocalToday } from "./useMenstrualReads";

export function MenstrualView({ onBack }: { readonly onBack: () => void }) {
  const [page, setPage] = useState<MenstrualPage>("calendar");
  const [settingsMounted, setSettingsMounted] = useState(false);
  const [settingsRequested, setSettingsRequested] = useState(false);
  const [today, setToday] = useState(() => dateKey(new Date()));
  const [month, setMonth] = useState(() => startOfMonth(calendarDate(today)));
  const [selected, setSelected] = useState(today);
  const [draft, setDraft] = useState<PeriodDraft | null>(null);
  const [editingDay, setEditingDay] = useState<DailyEditorTarget | null>(null);
  const dailyTrigger = useRef<HTMLButtonElement>(null);
  const [deleteTarget, setDeleteTarget] = useState<Pick<Period, "id" | "start_date"> | null>(null);
  const [busy, setBusy] = useState(false);
  const [writeError, setWriteError] = useState<string | null>(null);
  const write = useRef<AbortController | null>(null);
  const beforeEdit = useRef(month);
  const calendarGrid = useRef<HTMLDivElement>(null);
  const menuTrigger = useRef<HTMLButtonElement>(null);
  const deleteTrigger = useRef<HTMLButtonElement>(null);
  const toast = useToast("menstrual");
  const reads = useMenstrualReads(today, month, selected, settingsRequested);
  useSyncLocalToday(today, current => {
    setToday(current);
    if (!draft && !editingDay && selected === today) {
      setSelected(current);
      if (isSameMonth(month, calendarDate(today))) setMonth(startOfMonth(calendarDate(current)));
    }
  });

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
    setDraft(null); setEditingDay(null); setDeleteTarget(null); setWriteError(null); setBusy(false);
  }, [reads.expired]);

  async function runWrite<T>(
    task: (signal: AbortSignal) => Promise<T>,
    onSaved: (saved: T) => void,
    onError: (error: unknown) => string,
    success: string,
    inlineError = false,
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
      else {
        const message = onError(error);
        if (inlineError) setWriteError(message);
        else toast.show({ type: "error", text: message, dedupeKey: "menstrual-write-error" });
      }
      return false;
    } finally {
      if (write.current === controller) {
        write.current = null;
        setBusy(false);
      }
    }
  }

  function navigate(target: MenstrualPage) {
    if (write.current || draft || editingDay || target === page) return;
    if (target === "statistics" && reads.overview) reads.retryOverview();
    if (target === "cycles") {
      if (reads.periods && !reads.periodsRefreshing) reads.retryPeriods();
      setSettingsRequested(true);
    }
    if (target === "settings") {
      setSettingsMounted(true);
      setSettingsRequested(true);
    }
    setWriteError(null);
    setPage(target);
  }

  function saveSettings(patch: MenstrualSettingsPatch) {
    void runWrite(signal => patchMenstrualSettings(patch, signal), saved => {
      reads.applySettings(saved);
      reads.retryOverview();
    }, menstrualSettingsWriteError, "已保存经期设置");
  }

  function submit(
    task: (signal: AbortSignal) => Promise<Period | void>,
    success: string,
    id?: string,
    onSaved?: (period: Period | void) => void,
    inlineError = false,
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
          setDeleteTarget(null);
        }
        if (error.code === "NETWORK_ERROR" || error.code === "TIMEOUT") reads.refreshAfterWrite(id);
      }
      return menstrualWriteError(error);
    }, success, inlineError);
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
      }, clear ? "已清除当天记录" : "已保存当天记录", true);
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
  const predictedEnd = overview?.period_end_prediction ?? null;
  const nextRange = nextPeriodRange(next, today);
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
    const projection = projectMenstrualDay(date, periods, dailyByDate.get(date) ?? [], next, predictedEnd, today);
    projected.set(date, projection);
    return projection;
  }
  const needed = periodsForDays(periods, dateKey(startOfMonth(month)), dateKey(endOfMonth(month)), selected);
  const failure = needed.map(({ id }) => reads.days.get(id)?.error).find(Boolean);
  const pending = needed.some(({ id }) => !reads.days.has(id));

  const selectedDay = describeDay(selected);
  const singleRecord = selectedDay.records.length === 1 ? selectedDay.records[0] : undefined;
  const canEditDaily = (periodId: string) => Boolean(reads.days.get(periodId)?.data);
  const openDaily: EditMenstrualDay = (period, initial, trigger) => {
    dailyTrigger.current = trigger;
    setWriteError(null);
    setEditingDay({ id: period.id, date: selected, initial,
      startLabel: singleRecord ? undefined : shortDate(period.start_date, selected) });
  };
  const openDelete: DeleteMenstrualPeriod = (period, trigger) => {
    deleteTrigger.current = trigger; setWriteError(null); setDeleteTarget(period);
  };
  const canBackfill = Boolean(reads.periods?.data) && !periods.some(period => period.start_date === selected);

  return <TooltipProvider>
    <main className="mx-auto flex h-full min-h-0 w-full max-w-3xl flex-col overflow-hidden px-4 pb-4 pt-5 sm:px-0 sm:pb-8 sm:pt-8"
      aria-labelledby="menstrual-title">
      <MenstrualPageHeader page={page} disabled={busy || Boolean(draft || editingDay || deleteTarget)} loginExpired={reads.expired}
        onNavigate={navigate} onBack={onBack} />
      <PageScrollArea label="经期日历页面内容" topLabel="回到经期日历顶部" hidden={page !== "calendar" && !reads.expired}
        className="mt-3 sm:mt-4" contentClassName="space-y-3 sm:space-y-4">
        {reads.expired ? <section className="mist-glass rounded-[24px] px-4 py-3">
          <ReadError title="登录状态不可用" message="请登录后重试。" retry={reads.retrySession} label="重试" />
        </section> : <>
          <section className="mist-glass rounded-[24px] px-4 py-2.5 sm:px-5 sm:py-3" aria-labelledby="menstrual-forecast-title">
            {next ? <PredictionSummary titleId="menstrual-forecast-title" next={next} today={today} /> : <div className="space-y-1">
              <h2 id="menstrual-forecast-title" className="text-xs font-medium text-muted-strong">下次经期预计</h2>
              {!reads.overview && <Loading>正在加载预测</Loading>}
            </div>}
            {reads.overview?.error && <div className={next ? "mt-2" : "mt-1"}><ReadError title="预测加载失败" message={reads.overview.error} retry={reads.retryOverview} label="重试预测" /></div>}
          </section>
          <section className="mist-glass-strong mist-paper rounded-[24px] px-3 py-3 sm:px-5" aria-label="月历与日期详情">
            <MenstrualCalendar gridRef={calendarGrid} today={today} month={month} selected={selected} nextRange={nextRange} draft={draft} busy={busy}
              onMonthChange={setMonth} onSelect={selectDate} describeDay={describeDay} />
            {draft ? <PeriodRangeControls draft={draft} today={today} busy={busy} deleting={Boolean(deleteTarget)} menuTrigger={menuTrigger}
              onEndpoint={selectEndpoint}
              onClearEnd={() => { setDraft(clearDraftEnd(draft)); setWriteError(null); }}
              onRestoreEnd={() => { setDraft(restoreDraftEnd(draft)); setWriteError(null); }}
              onSave={saveRange} onCancel={() => { setDraft(null); setMonth(beforeEdit.current); setWriteError(null); }}
              onDelete={() => { if (draft.original) { deleteTrigger.current = menuTrigger.current; setDeleteTarget(draft.original); setWriteError(null); } }} /> : <div className="px-1">
              <MenstrualDateDetail date={selected} today={today} day={selectedDay} next={next} busy={busy}
                deleting={Boolean(deleteTarget)} canEditDaily={canEditDaily} onEditDaily={openDaily} onAdjust={openDraft} onDelete={openDelete} />
              <PeriodActions key={selected} singlePeriod={singleRecord?.period} hasDivider={hasDailySummary(singleRecord?.daily)}
                dailyAction={singleRecord && canEditDaily(singleRecord.period.id) && <DailyRecordAction period={singleRecord.period}
                  daily={singleRecord.daily} busy={busy} onEdit={openDaily} />}
                onAdjust={openDraft} onDelete={openDelete} candidates={endCandidates(periods, selected)} canBackfill={canBackfill}
                canStart={canBackfill && !selectedDay.records.length} busy={busy} deleting={Boolean(deleteTarget)}
                onStart={() => void submit(signal => createMenstrualPeriod({ start_date: selected }, signal), "已记录经期开始")}
                onBackfill={() => openDraft()}
                onEnd={period => submit(signal => patchMenstrualPeriod(period.id, { actual_end_date: selected }, signal), "已记录实际结束日", period.id)} />
            </div>}
            <div className="px-1">
              <div className="empty:hidden mt-2 space-y-1.5">
                {(!reads.periods || reads.periodsRefreshing) && <Loading>正在加载经期记录</Loading>}
                {reads.periods?.error && <ReadError title="经期记录加载失败" message={reads.periods.error} retry={reads.retryPeriods} label="重试经期记录" />}
                {failure && <ReadError title="部分每日记录加载失败" message={failure} retry={reads.retryDays} label="重试每日明细" />}
                {pending && <Loading>正在加载每日明细</Loading>}
              </div>
            </div>
          </section>
        </>}
      </PageScrollArea>
      {!reads.expired && page === "statistics" && <MenstrualStatistics overview={reads.overview} onRetry={reads.retryOverview} onOpenCycleDetail={() => navigate("cycles")} />}
      {!reads.expired && page === "cycles" && <MenstrualCycleDetail periods={reads.periods} settings={reads.settings} onRetry={reads.retryPeriods} />}
      {!reads.expired && settingsMounted && <MenstrualSettingsView hidden={page !== "settings"} settings={reads.settings}
        busy={busy} onRetry={reads.retrySettings} onSave={saveSettings} />}
      {!reads.expired && editingDay && <MenstrualDailySheet target={editingDay} today={today} busy={busy}
        error={writeError} trigger={dailyTrigger} onClose={closeDaily} onSave={saveDaily} />}
      {!reads.expired && deleteTarget && <PeriodDeleteDialog periodStart={deleteTarget.start_date} busy={busy} finalFocus={deleteTrigger}
        error={writeError} onClose={() => { setDeleteTarget(null); setWriteError(null); }}
        onConfirm={() => void submit(signal => deleteMenstrualPeriod(deleteTarget.id, signal), "已删除经期", deleteTarget.id, () => {
          setDeleteTarget(null); if (draft?.original?.id === deleteTarget.id) setDraft(null);
        }, true)} />}
    </main>
  </TooltipProvider>;
}
