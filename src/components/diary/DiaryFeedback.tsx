import { Button } from "@/components/ui/button";
import { LoadingStatus } from "@/components/ui/skeleton";

export function DiaryFeedback({ loading, error, retained, target, onRetry }: {
  readonly loading: boolean;
  readonly error: string | null;
  readonly retained: boolean;
  readonly target: "日历" | "正文";
  readonly onRetry: () => void;
}) {
  return <>
    {loading && <LoadingStatus size="xs" className="py-3 text-[13px]" label={retained ? `正在刷新${target}…` : `正在读取${target}…`} />}
    {error && <div role="alert" className="py-3 text-[13px] leading-6">
      <p className="text-destructive-foreground">{retained ? `刷新未成功，以下保留上次读取的${target === "日历" ? "索引" : "正文"}。` : ""}{error}</p>
      <Button variant="soft-primary" size="compact" className="mt-2" onClick={onRetry}>重新读取{target}</Button>
    </div>}
  </>;
}
