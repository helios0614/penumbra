import { useId, useMemo, useState } from "react";
import { ChevronRight, CircleAlert, Copy, RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { GenerationError } from "@/domain/message/message-types";
import { cn } from "@/lib/utils";
import { useCopyFeedback } from "./copy-feedback";
import { presentGenerationError } from "./generation-error-presentation";

export function generationErrorText(error: GenerationError): string {
  const view = presentGenerationError(error);
  const headerMeta = [view.provider, view.httpStatus ? `HTTP ${view.httpStatus}` : undefined]
    .filter(Boolean)
    .join("，");
  const headline = headerMeta ? `${view.title}（${headerMeta}）` : view.title;
  return [
    headline,
    view.errorType ? `类型：${view.errorType}` : undefined,
    view.exceptionType ? `异常类型：${view.exceptionType}` : undefined,
    view.stage ? `异常阶段：${view.stage}` : undefined,
    view.message,
    view.rawDiagnosticJson,
  ]
    .filter(Boolean)
    .join("\n");
}

export function GenerationErrorCard({
  error,
  fallback,
  className,
  onDismiss,
  onRegenerate,
  unavailableReason,
}: {
  readonly error?: GenerationError;
  readonly fallback?: string;
  readonly className?: string;
  readonly onDismiss?: () => void;
  readonly onRegenerate?: () => void;
  readonly unavailableReason?: string | null;
}) {
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  const view = useMemo(() => presentGenerationError(error, fallback), [error, fallback]);
  const copy = useCopyFeedback(view.copyText);
  const hasMetaRow = Boolean(view.errorType || view.exceptionType || view.stage);

  return (
    <section
      data-chat-non-body
      aria-label="生成错误"
      className={cn(
        "mist-glass chat-generation-error-card w-full min-w-0 overflow-hidden rounded-[var(--radius-lg)] px-3.5 py-3 text-foreground",
        className,
      )}
    >
      <div data-error-summary className="min-w-0">
        <div className="flex flex-wrap items-start justify-between gap-x-2 gap-y-1">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <CircleAlert
              className="size-3.5 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <span className="text-[13px] font-medium leading-5 text-foreground">
              {view.title}
            </span>
            {view.provider && (
              <span className="text-xs font-normal leading-4 text-muted-foreground">
                {`· ${view.provider}`}
              </span>
            )}
          </div>
          {view.httpStatus && (
            <span className="inline-flex shrink-0 items-center rounded-md border border-border-strong/60 bg-foreground/[0.04] px-1.5 py-0.5 font-mono text-[11px] font-medium leading-4 tabular-nums text-muted-strong dark:bg-foreground/[0.07]">
              {`HTTP ${view.httpStatus}`}
            </span>
          )}
        </div>

        {hasMetaRow && (
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs leading-[1.45]">
            {view.errorType && (
              <span className="min-w-0 break-all [overflow-wrap:anywhere]">
                <span className="text-muted-foreground">类型：</span>
                <code className="font-mono text-[11.5px] text-muted-strong">
                  {view.errorType}
                </code>
              </span>
            )}
            {view.exceptionType && (
              <span className="min-w-0 break-all [overflow-wrap:anywhere]">
                <span className="text-muted-foreground">异常类型：</span>
                <code className="font-mono text-[11.5px] text-foreground">
                  {view.exceptionType}
                </code>
              </span>
            )}
            {view.stage && (
              <span className="min-w-0 break-words [overflow-wrap:anywhere]">
                <span className="text-muted-foreground">异常阶段：</span>
                <span className="text-foreground">{view.stage}</span>
              </span>
            )}
          </div>
        )}

        {view.message && (
          <p className="mt-1.5 whitespace-pre-wrap break-words text-[13px] leading-[1.55] text-foreground [overflow-wrap:anywhere]">
            {view.message}
          </p>
        )}
      </div>

      {view.hasDetails && (
        <div className="mt-2 min-w-0">
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={detailsId}
            onClick={() => setExpanded((open) => !open)}
            className="-ms-1.5 inline-flex min-h-7 cursor-pointer items-center gap-1 rounded-md px-1.5 py-1 text-xs font-medium text-muted-foreground transition-colors duration-150 hover:bg-foreground/[0.04] hover:text-muted-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 motion-reduce:transition-none"
          >
            <ChevronRight
              className={cn(
                "size-3.5 shrink-0 transition-transform duration-200 motion-reduce:transition-none",
                expanded && "rotate-90",
              )}
              aria-hidden="true"
            />
            <span>错误详情</span>
          </button>

          <div
            id={detailsId}
            data-error-details-panel
            hidden={!expanded}
            className="mt-1.5 min-w-0 space-y-2 border-t border-border pt-2"
          >
            {view.detailItems.length > 0 && (
              <dl className="min-w-0 space-y-1.5 text-[11.5px] leading-4">
                {view.detailItems.map((item) => (
                  <div key={item.label} className="min-w-0 space-y-0.5">
                    <dt className="text-[11px] font-medium text-muted-foreground">
                      {item.label}
                    </dt>
                    {item.values.map((value) => (
                      <dd
                        key={value}
                        className={cn(
                          "min-w-0 break-all text-muted-strong [overflow-wrap:anywhere]",
                          item.mono && "font-mono text-[11px] leading-[1.45]",
                        )}
                      >
                        {value}
                      </dd>
                    ))}
                  </div>
                ))}
              </dl>
            )}

            {view.rawDiagnosticJson && (
              <div className="min-w-0">
                <div className="mb-1 text-[11px] font-medium text-muted-foreground">
                  原始响应
                </div>
                <pre className="scrollbar-none max-h-72 min-w-0 max-w-full overflow-x-hidden overflow-y-auto whitespace-pre-wrap break-all rounded-lg border border-border bg-foreground/[0.03] px-2.5 py-2 font-mono text-[11px] leading-[1.45] text-muted-strong [overflow-wrap:anywhere] dark:bg-foreground/[0.05]">
                  {view.rawDiagnosticJson}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}

      <div
        data-error-actions
        className="mt-2.5 flex items-center justify-between gap-2 border-t border-border pt-2"
      >
        <div className="flex min-w-0 items-center">
          {(onRegenerate || unavailableReason) && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={onRegenerate}
              disabled={!onRegenerate}
              title={!onRegenerate ? unavailableReason ?? undefined : undefined}
              aria-label="重新生成回复"
              className="min-h-7 gap-1.5 rounded-lg border-border-strong/50 bg-transparent px-2.5 text-xs font-medium text-muted-strong shadow-none hover:bg-foreground/[0.04] hover:text-foreground"
            >
              <RefreshCw className="size-3.5" aria-hidden="true" />
              <span>重新生成</span>
            </Button>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  size="icon-sm"
                  variant="ghost"
                  aria-label="复制错误信息"
                  className="text-muted-foreground hover:text-foreground"
                  onClick={() => void copy()}
                />
              }
            >
              <Copy className="size-3.5" aria-hidden="true" />
            </TooltipTrigger>
            <TooltipContent>复制错误信息</TooltipContent>
          </Tooltip>

          {onDismiss && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <Button
                    type="button"
                    size="icon-sm"
                    variant="ghost"
                    aria-label="移除错误"
                    className="text-muted-foreground hover:text-foreground"
                    onClick={onDismiss}
                  />
                }
              >
                <X className="size-3.5" aria-hidden="true" />
              </TooltipTrigger>
              <TooltipContent>移除错误</TooltipContent>
            </Tooltip>
          )}
        </div>
      </div>
    </section>
  );
}
