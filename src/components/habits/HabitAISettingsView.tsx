import { useEffect, useRef } from "react";
import { ArrowLeft, CalendarCheck2, History, LoaderCircle, PencilLine, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageHeader, PageHeaderAction } from "@/components/ui/page-header";
import { PageScrollArea } from "@/components/ui/page-scroll-area";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { HabitAISetting } from "@/domain/habits/habits-types";
import type { useHabitAISettings } from "./useHabitAISettings";

const labels = {
  enabled: { label: "AI 能力接入", description: null, icon: Sparkles },
  inject_today: { label: "今日打卡状态", description: "在对话上下文中提供今日打卡近况。", icon: CalendarCheck2 },
  query_records: { label: "查询打卡数据", description: "查询习惯、历史记录及统计。", icon: History },
  write_records: { label: "代为打卡", description: "帮助记录、修正及取消打卡。", icon: PencilLine },
} as const;

const surface = "mist-glass-strong mist-paper rounded-[24px] px-4 sm:px-5";

export function HabitAISettingsView({ onBack, settings }: {
  readonly onBack: () => void;
  readonly settings: ReturnType<typeof useHabitAISettings>;
}) {
  const { saved, busy, readError, saveErrors, change, retry } = settings;
  const title = useRef<HTMLSpanElement>(null);
  useEffect(() => title.current?.focus({ preventScroll: true }), []);

  function renderSetting(field: HabitAISetting) {
    if (!saved) return null;
    const { label, description, icon: Icon } = labels[field];
    const id = `habit-ai-${field}`;
    const unavailable = field === "enabled" ? busy.size > 0 && !busy.has(field) : !saved.enabled || busy.has("enabled");
    return <div className="py-3 sm:py-4">
      <div className="flex items-center gap-3">
        <Icon aria-hidden="true" className={cn("size-5 shrink-0", field === "enabled" ? "text-primary-ink" : "text-muted-foreground")} />
        <div className="min-w-0 flex-1">
          <label htmlFor={id} id={`${id}-label`} className="block break-words text-sm font-medium">{label}</label>
          {description && <p id={`${id}-description`} className="mt-1 text-xs leading-5 text-muted-foreground">{description}</p>}
        </div>
        <Switch id={id} aria-labelledby={`${id}-label`} aria-describedby={description ? `${id}-description` : undefined}
          checked={saved[field]} busy={busy.has(field)} disabled={unavailable} className="shrink-0"
          onCheckedChange={checked => change(field, checked)} />
      </div>
      {saveErrors[field] && <p className="mt-1 pl-8 text-xs text-destructive" role="alert">{saveErrors[field]}</p>}
    </div>;
  }

  return <TooltipProvider>
    <main className="mx-auto flex h-full min-h-0 w-full max-w-3xl flex-col overflow-hidden px-4 pb-4 pt-5 sm:px-0 sm:pb-8 sm:pt-8"
      aria-labelledby="habit-ai-settings-title">
      <PageHeader eyebrow="RITUALS SETTINGS" title={<span ref={title} tabIndex={-1} className="focus-visible:outline-none!">打卡设置</span>}
        titleId="habit-ai-settings-title" description={null} actions={<Tooltip>
          <TooltipTrigger render={<PageHeaderAction aria-label="返回打卡" onClick={onBack} />}><ArrowLeft aria-hidden="true" /></TooltipTrigger>
          <TooltipContent>返回打卡</TooltipContent>
        </Tooltip>} />
      <PageScrollArea label="打卡设置页面内容" topLabel="回到打卡设置顶部" className="mt-3 sm:mt-4">
        {readError ? <section className={cn(surface, "space-y-3 py-4")}>
          <p className="text-sm text-muted-strong" role="alert">{readError}</p>
          <Button size="comfortable" variant="soft-primary" onClick={retry}>重新读取设置</Button>
        </section> : saved ? <div className="space-y-4 pb-2">
          <section className={surface} aria-label="AI 能力接入">{renderSetting("enabled")}</section>
          <div className={cn(surface, "pt-3 sm:pt-4")}>
            <section aria-labelledby="habit-ai-context-heading">
              <h2 id="habit-ai-context-heading" className="text-xs font-medium text-muted-foreground">上下文注入</h2>
              {renderSetting("inject_today")}
            </section>
            <section aria-labelledby="habit-ai-commands-heading" className="border-t border-border/60 pt-3 sm:pt-4">
              <h2 id="habit-ai-commands-heading" className="text-xs font-medium text-muted-foreground">按需调用能力</h2>
              <div className="divide-y divide-border/60">
                {renderSetting("query_records")}
                {renderSetting("write_records")}
              </div>
            </section>
          </div>
        </div> : <p className={cn(surface, "flex items-center gap-2 py-4 text-sm text-muted-foreground")} role="status">
          <LoaderCircle aria-hidden="true" className="size-4 animate-spin motion-reduce:animate-none" />正在读取打卡设置
        </p>}
      </PageScrollArea>
    </main>
  </TooltipProvider>;
}
