import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { MCPError } from "@/domain/mcp/mcp-client";
export function MCPFailure({ error, retry }: { error: MCPError | null; retry?: () => void }) {
  return error && <div role="alert" className="space-y-2 rounded-xl bg-destructive/10 p-3 text-xs leading-relaxed text-destructive-foreground"><p className="break-words">{error.message}{error.status > 0 && `（HTTP ${error.status}）`}</p>{retry && <Button variant="outline" size="compact" onClick={retry}>重新读取</Button>}</div>;
}
export function MCPDialog({ title, description, children, footer, close, busy = false, bodyAsForm = false, disablePointerDismissal = false, closeLabel }: {
  title: string; description: string; children: ReactNode; footer?: ReactNode; close: () => void; busy?: boolean; bodyAsForm?: boolean; disablePointerDismissal?: boolean; closeLabel?: string;
}) {
  return <Dialog open disablePointerDismissal={disablePointerDismissal || busy} onOpenChange={(open, event) => { if (!open && busy) event.cancel(); else if (!open) close(); }}>
    <DialogContent className="sm:max-w-lg" closeButtonProps={{ disabled: busy, "aria-label": closeLabel ?? `关闭${title}` }}>
      <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>{description}</DialogDescription></DialogHeader>
      <DialogBody className="space-y-4" render={bodyAsForm ? <form autoComplete="off" onSubmit={event => event.preventDefault()} /> : undefined}>{children}</DialogBody>
      <DialogFooter>{footer ?? <Button variant="ghost" disabled={busy} onClick={close}>关闭</Button>}</DialogFooter>
    </DialogContent>
  </Dialog>;
}
