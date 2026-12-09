import type { QuickNoteController } from "@/application/quick-note/quick-note-controller";
import type { QuickNoteState } from "@/application/quick-note/quick-note-state";
import { Button } from "@/components/ui/button";
import { LoadingStatus, Skeleton, SkeletonRegion } from "@/components/ui/skeleton";

export function QuickNoteFeedback({ state, controller }: { readonly state: QuickNoteState; readonly controller: QuickNoteController | null }) {
  return <>
    {state.notice && !state.notice.toast && <p role={state.notice.tone === "error" ? "alert" : "status"} className={`my-3 text-sm leading-6 ${state.notice.tone === "error" ? "text-destructive" : "text-muted-strong"}`}>{state.notice.text}</p>}
    {state.pending && <LoadingStatus className="my-3" label={state.pending.kind === "step1" ? "正在请求 Step 1…" : state.pending.kind === "step2" ? "正在请求 Step 2…" : state.pending.kind === "delete" ? "正在删除…" : state.pending.kind === "backfill" ? "正在提交补写请求…" : "正在处理…"} />}
    {state.status === "loading" && (!state.data ? <SkeletonRegion label="正在读取速记…" className="divide-y divide-primary/10 py-2">
      {[0, 1, 2].map((item) => (
        <div key={item} className="space-y-2.5 py-4">
          <div className="flex items-center justify-between gap-3"><Skeleton className="h-3.5 w-28" /><Skeleton className="h-3 w-16" /></div>
          <Skeleton className="h-3.5 w-full" />
          <Skeleton className="h-3.5 w-4/5" />
        </div>
      ))}
    </SkeletonRegion> : <LoadingStatus label="正在读取速记…" className="py-3" />)}
    {state.error && <div role="alert" className="py-4 text-sm"><p className="text-destructive">{state.error}</p><Button variant="outline" className="mt-3 h-11" onClick={() => void controller?.load()}>重新读取记录</Button></div>}
  </>;
}
