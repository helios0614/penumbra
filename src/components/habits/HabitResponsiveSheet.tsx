import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogBody,
  DialogCloseButton,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { cn } from "@/lib/utils";

function useIsMobileViewport(): boolean {
  const [mobile, setMobile] = useState(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
    return window.matchMedia("(max-width: 639px)").matches;
  });

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const media = window.matchMedia("(max-width: 639px)");
    const sync = () => setMobile(media.matches);
    sync();
    media.addEventListener?.("change", sync);
    return () => media.removeEventListener?.("change", sync);
  }, []);

  return mobile;
}

export interface HabitResponsiveSheetProps {
  readonly open: boolean;
  readonly title: ReactNode;
  readonly description?: ReactNode;
  readonly busy?: boolean;
  readonly closeLabel?: string;
  readonly contentClassName?: string;
  readonly contentStyle?: CSSProperties;
  readonly footer?: ReactNode;
  readonly onClose: () => void;
  readonly children: ReactNode;
}

export function HabitResponsiveSheet({
  open,
  title,
  description,
  busy = false,
  closeLabel = "关闭",
  contentClassName,
  contentStyle,
  footer,
  onClose,
  children,
}: HabitResponsiveSheetProps) {
  const isMobile = useIsMobileViewport();

  const handleOpenChange = (nextOpen: boolean, details: { cancel: () => void }) => {
    if (nextOpen) return;
    if (busy) {
      details.cancel();
      return;
    }
    onClose();
  };

  if (isMobile) {
    return (
      <Sheet open={open} onOpenChange={handleOpenChange}>
        <SheetContent
          side="bottom"
          aria-modal="true"
          showCloseButton={false}
          style={contentStyle}
          className={cn(
            "mx-auto max-h-[calc(100dvh-max(1rem,env(safe-area-inset-top)))] w-full max-w-lg gap-0 overflow-hidden rounded-t-[28px] motion-reduce:transition-none",
            contentClassName,
          )}
        >
          <SheetHeader className="relative shrink-0 border-b border-border px-5 py-4 pr-16">
            <SheetTitle className="font-sans text-lg font-semibold leading-7 text-foreground">
              {title}
            </SheetTitle>
            {description && (
              <SheetDescription className="text-[13px] leading-5 text-muted-foreground">
                {description}
              </SheetDescription>
            )}
            <SheetClose
              disabled={busy}
              aria-label={closeLabel}
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-lg"
                  disabled={busy}
                  className="absolute right-3 top-3 size-11 rounded-xl p-0 text-muted-strong hover:bg-background/45 hover:text-foreground"
                />
              }
            >
              <X className="size-4" aria-hidden="true" />
            </SheetClose>
          </SheetHeader>
          <div className="scrollbar-none min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4">
            {children}
          </div>
          {footer && (
            <SheetFooter className="flex-row flex-wrap items-center justify-end gap-2 border-t border-border px-5 pt-3 pb-[calc(0.875rem+env(safe-area-inset-bottom))]">
              {footer}
            </SheetFooter>
          )}
        </SheetContent>
      </Sheet>
    );
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        showCloseButton={false}
        style={contentStyle}
        className={cn("max-w-md", contentClassName)}
      >
        <DialogHeader className="relative pr-14">
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
          <DialogCloseButton aria-label={closeLabel} disabled={busy} />
        </DialogHeader>
        <DialogBody>{children}</DialogBody>
        {footer && <DialogFooter>{footer}</DialogFooter>}
      </DialogContent>
    </Dialog>
  );
}
