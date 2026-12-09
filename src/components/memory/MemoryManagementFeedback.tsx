import { RefreshCw } from "lucide-react";
import { taskFailure, type MemoryManagementState } from "@/application/memory-management";
import { Button } from "@/components/ui/button";
export function MemoryManagementFeedback({ state, onRefreshTask }: { readonly state: MemoryManagementState; readonly onRefreshTask: (id: string) => void }) {
  const pendingTasks = state.tasks.filter(({ task }) => task.state === "pending");
  if (!state.digestPending && !pendingTasks.length) return null;
  return <div className="border-b border-primary/10 px-4 py-3 text-xs leading-6 sm:px-6" data-memory-management-feedback>
    {state.digestPending && <p role="status">正在批量总结，可能包含新增消息和已入队的历史来源，请稍候…</p>}
    {pendingTasks.map(({ task, reading, error }) => <div key={task.id} className="mt-2 flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-primary/10 pt-2 first:mt-0 first:border-t-0 first:pt-0" data-memory-task={task.id}>
      <div className="min-w-0 flex-1 basis-40">
        <p role="status" className="text-muted-strong">{task.lastError ? "来源总结失败，任务仍待处理" : "来源已加入待总结队列"} · {task.sourceCount} 条来源消息</p>
        <p className="text-muted-foreground">{task.lastError ? `${taskFailure(task.lastError)}任务已保留。` : "尚未确认执行；可通过“总结新记忆”处理增量与历史队列。"}</p>
        {error && <p role="alert" className="text-destructive-foreground">状态暂时无法读取，请稍后查询。</p>}
      </div>
      <Button variant="ghost" size="compact" disabled={reading} aria-busy={reading} onClick={() => onRefreshTask(task.id)}><RefreshCw className="size-3.5" aria-hidden="true" />查询状态</Button>
    </div>)}
  </div>;
}
