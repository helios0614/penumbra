import { Button } from "@/components/ui/button";
import { LoadingStatus } from "@/components/ui/skeleton";

export function SettingsReadbackStatus({ pending, error, onRefresh }: {
  pending: "read" | "save" | null;
  error: string;
  onRefresh: () => void;
}) {
  return <>
    {pending && <LoadingStatus size="xs" label={pending === "read" ? "正在读取配置…" : "正在保存并读取配置…"} />}
    {error && <div className="space-y-1">
      <p role="alert" className="break-words text-xs text-destructive-foreground">{error}</p>
      <Button type="button" variant="outline" size="compact" onClick={onRefresh}>重新读取</Button>
    </div>}
  </>;
}
