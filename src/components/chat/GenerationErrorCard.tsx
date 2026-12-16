import { Copy, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { GenerationError } from "@/domain/message/message-types";
import { useCopyFeedback } from "./copy-feedback";

export function generationErrorText(error: GenerationError): string {
  const [first, ...details] = error.text.split("\n");
  const http = first.match(/^\[(硅基流动|Gemini|中转站|自定义 API|Anthropic API|模型服务)\s*错误\s+(\d{3})\]\s*provider_request_failed$/);
  const marker = /^\[请求出错:\s*[a-z0-9_]+\]$/.test(first);
  const headline = http ? `模型服务请求失败（${http[1]}，HTTP ${http[2]}）`
    : marker ? "当前回复生成失败。" : first;
  const diagnostic = error.diagnostic;
  const fields = diagnostic && Object.keys(diagnostic).length
    ? [JSON.stringify(diagnostic, null, 2)] : [];
  return [headline, ...details, ...fields].join("\n");
}

export function GenerationErrorCard({ error, fallback, onDismiss, onRegenerate, unavailableReason }: {
  readonly error?: GenerationError;
  readonly fallback?: string;
  readonly onDismiss?: () => void;
  readonly onRegenerate?: () => void;
  readonly unavailableReason?: string | null;
}) {
  const text = error ? generationErrorText(error) : fallback ?? "";
  const copy = useCopyFeedback(error ? [error.text, error.diagnostic && JSON.stringify(error.diagnostic, null, 2)]
    .filter(Boolean).join("\n") : text);
  return <section data-chat-non-body aria-label="生成错误"
    className="mist-glass mt-1 w-full min-w-0 rounded-xl px-3 py-2.5 text-sm text-foreground">
    <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">{text}</p>
    <div className="mt-1 flex flex-wrap items-center gap-1">
      {(onRegenerate || unavailableReason) && <Button type="button" size="sm" variant="outline"
        onClick={onRegenerate} disabled={!onRegenerate} title={!onRegenerate ? unavailableReason ?? undefined : undefined}
        aria-label="重新生成回复">重新生成</Button>}
      <Tooltip>
        <TooltipTrigger render={<Button type="button" size="icon-sm" variant="ghost"
          aria-label="复制错误信息" onClick={() => void copy()} />}>
          <Copy className="size-4" aria-hidden="true" />
        </TooltipTrigger>
        <TooltipContent>复制错误信息</TooltipContent>
      </Tooltip>
      {onDismiss && <Tooltip>
        <TooltipTrigger render={<Button type="button" size="icon-sm" variant="ghost"
          aria-label="移除错误" onClick={onDismiss} />}>
          <X className="size-4" aria-hidden="true" />
        </TooltipTrigger>
        <TooltipContent>移除错误</TooltipContent>
      </Tooltip>}
    </div>
  </section>;
}
