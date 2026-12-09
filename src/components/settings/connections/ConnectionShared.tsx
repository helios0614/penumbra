import { Button } from "@/components/ui/button";
import type { ConnectionList, RegistryError } from "@/domain/registry/registry-types";

export function ConnectionError({ error, onRetry }: { error: RegistryError | null; onRetry?: () => void }) {
  if (!error) return null;
  return <div role="alert" className="space-y-2 rounded-xl bg-destructive/10 p-3 text-xs leading-relaxed text-destructive-foreground">
    <p className="break-words">{error.message}</p>{onRetry && <Button size="compact" variant="outline" onClick={onRetry}>重试</Button>}
  </div>;
}
export function RegistryVersion({ value, writeSubject = "连接" }: { value: ConnectionList; writeSubject?: string }) {
  return <div className={value.migration_required || value.diagnosticCount || value.deferredCount ? "space-y-1 rounded-xl bg-warning/10 px-3 py-2 text-xs text-warning-foreground" : "text-xs text-muted-foreground"} aria-label="配置版本状态">
    {value.migration_required && <p>配置待升级：保存{writeSubject}后将自动更新为新格式。</p>}
    {(value.diagnosticCount > 0 || value.deferredCount > 0) && <p>{value.diagnosticCount} 项配置异常 · {value.deferredCount} 项待确认，请检查。</p>}
  </div>;
}
