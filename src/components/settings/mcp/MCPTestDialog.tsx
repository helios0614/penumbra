import { useEffect } from "react";
import { LoadingStatus } from "@/components/ui/skeleton";
import { testServer } from "@/domain/mcp/mcp-client";
import { useMCPTask } from "./useMCPTask";
import { MCPDialog, MCPFailure } from "./MCPShared";
export interface TestInput { id: string; body: Record<string, unknown> }
export function MCPTestDialog({ input, close, stale }: { input: TestInput; close: () => void; stale: () => void }) {
  const task = useMCPTask<Awaited<ReturnType<typeof testServer>>>();
  useEffect(() => { void task.run(signal => testServer(input.id, input.body, signal)); }, []);
  useEffect(() => { if (task.state.error?.code === "stale_secret_ref") stale(); }, [task.state.error]);
  return <MCPDialog title="连接测试结果" description="仅本次测试，不保存草稿、不启用服务器，也不修改最近验证记录。" close={close}>
    {task.state.busy && <LoadingStatus size="xs" label="正在测试连接…" />}
    <MCPFailure error={task.state.error} />
    {task.state.data && <div role="status" className="space-y-2.5 text-sm">
      <p className={task.state.data.success ? "font-medium text-success-foreground" : "font-medium text-destructive-foreground"}>{task.state.data.success ? "测试成功" : "测试失败"}</p>
      <p className="text-xs text-muted-strong">返回工具：{task.state.data.count} 项</p>
      {task.state.data.error && <p className="break-words rounded-xl bg-destructive/10 p-3 text-xs leading-relaxed text-destructive-foreground">{task.state.data.error}</p>}
    </div>}
  </MCPDialog>;
}
