import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageScrollArea } from "@/components/ui/page-scroll-area";
import { Switch } from "@/components/ui/switch";
import type { MenstrualSettings, MenstrualSettingsPatch } from "@/domain/menstrual/menstrual-client";
import { Loading, ReadError } from "./MenstrualReadFeedback";
import { settingsChanges, settingsDraft } from "./menstrual-settings-form";
import type { MenstrualRead } from "./useMenstrualReads";

interface SettingsActions {
  readonly busy: boolean;
  readonly error: string | null;
  readonly onSave: (patch: MenstrualSettingsPatch) => void;
}

export function MenstrualSettingsView({ settings, hidden, onRetry, ...actions }: SettingsActions & {
  readonly hidden: boolean;
  readonly settings: MenstrualRead<MenstrualSettings> | undefined;
  readonly onRetry: () => void;
}) {
  return <PageScrollArea label="经期设置页面内容" topLabel="回到经期设置顶部" hidden={hidden} className="mt-3 sm:mt-4">
    <section className="mist-glass-strong mist-paper rounded-[24px] px-4 py-4 sm:px-5" aria-label="经期设置表单">
      {!settings && <Loading>正在读取经期设置</Loading>}
      {settings?.error && <ReadError title="经期设置读取失败" message={settings.error} retry={onRetry} label="重试经期设置" />}
      {settings?.data && <SettingsForm key={JSON.stringify(settings.data)} saved={settings.data} {...actions} />}
    </section>
  </PageScrollArea>;
}

function ReferenceInput({ name, label, value, changed, invalid, disabled }: {
  readonly name: string;
  readonly label: string;
  readonly value: string;
  readonly changed: (value: string) => void;
  readonly invalid: boolean;
  readonly disabled: boolean;
}) {
  return <div>
    <div className="flex items-center gap-2">
      <label htmlFor={name} className="min-w-0 flex-1 text-sm font-medium">{label}</label>
      <Input id={name} type="text" inputMode="numeric" surface="translucent" value={value}
        placeholder="未设置" aria-invalid={invalid || undefined}
        aria-describedby={invalid ? `${name}-error` : "menstrual-reference-hint"} disabled={disabled}
        onChange={event => changed(event.currentTarget.value)} className="w-20 shrink-0 text-right tabular-nums" />
      <span className="text-xs text-muted-strong" aria-hidden="true">天</span>
    </div>
    {invalid && <p id={`${name}-error`} className="mt-1 text-xs text-destructive" role="alert">请输入 1–366 的整数，或留空。</p>}
  </div>;
}

function SettingsForm({ saved, busy, error, onSave }: SettingsActions & { readonly saved: MenstrualSettings }) {
  const [draft, setDraft] = useState(() => settingsDraft(saved));
  const { invalidCycle, invalidDuration, patch } = settingsChanges(draft, saved);
  const canSave = Boolean(patch && Object.keys(patch).length);
  return <form className="space-y-4" onSubmit={event => {
    event.preventDefault();
    if (patch && canSave && !busy) onSave(patch);
  }}>
    <div className="space-y-2.5">
      <p id="menstrual-reference-hint" className="text-xs text-muted-strong">参考天数可留空，填写时须为 1–366 的整数。</p>
      <ReferenceInput name="menstrual-reference-cycle" label="参考周期天数" value={draft.cycle}
        changed={cycle => setDraft(current => ({ ...current, cycle }))} invalid={invalidCycle} disabled={busy} />
      <ReferenceInput name="menstrual-reference-duration" label="参考经期持续天数" value={draft.duration}
        changed={duration => setDraft(current => ({ ...current, duration }))} invalid={invalidDuration} disabled={busy} />
    </div>
    <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
      <div className="min-w-0 space-y-1">
        <p id="menstrual-include-estimates" className="text-sm font-medium">允许预计结束日期参与统计</p>
        <p id="menstrual-include-estimates-description" className="text-xs leading-5 text-muted-strong">
          仅在没有实际结束日期时使用，可能影响持续天数统计与后续预测。
        </p>
      </div>
      <Switch checked={draft.includeEstimates} disabled={busy} aria-labelledby="menstrual-include-estimates"
        aria-describedby="menstrual-include-estimates-description"
        onCheckedChange={includeEstimates => setDraft(current => ({ ...current, includeEstimates }))} />
    </div>
    {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
    <div className="flex justify-end border-t border-border pt-3" data-toast-obstacle="true">
      <Button type="submit" size="comfortable" disabled={!canSave} loading={busy}>保存设置</Button>
    </div>
  </form>;
}
