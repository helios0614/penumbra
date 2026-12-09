import type * as React from "react";
import { LoaderCircle } from "lucide-react";

import { cn } from "@/lib/utils";

/** Decorative placeholder block for structured page/list loading. */
export function Skeleton({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      aria-hidden="true"
      data-slot="skeleton"
      className={cn(
        "animate-pulse rounded-full bg-foreground/8 motion-reduce:animate-none dark:bg-foreground/12",
        className,
      )}
      {...props}
    />
  );
}

/** Accessible live container for skeleton placeholders; retains status text for screen readers. */
export function SkeletonRegion({
  label,
  className,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  readonly label: string;
}) {
  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      data-slot="skeleton-region"
      className={cn("min-w-0", className)}
      {...props}
    >
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}

/** Compact spinner + label for dialogs, popovers, and transient async operations. */
export function LoadingStatus({
  label,
  size = "sm",
  className,
  ...props
}: Omit<React.ComponentProps<"p">, "children"> & {
  readonly label: string;
  readonly size?: "xs" | "sm";
}) {
  return (
    <p
      role="status"
      data-slot="loading-status"
      className={cn(
        "flex items-center gap-2 text-muted-strong",
        size === "xs" ? "text-xs leading-5" : "text-sm leading-6",
        className,
      )}
      {...props}
    >
      <LoaderCircle
        aria-hidden="true"
        className={cn(
          "shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none",
          size === "xs" ? "size-3.5" : "size-4",
        )}
      />
      <span>{label}</span>
    </p>
  );
}
