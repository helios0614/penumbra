import { LoaderCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

export function Loading({ children }: { readonly children: string }) {
  return <p className="flex items-center gap-2 text-sm text-muted-strong" role="status">
    <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />{children}
  </p>;
}

export function ReadError({ title, message, retry, label }: {
  readonly title: string; readonly message: string; readonly retry: () => void; readonly label: string;
}) {
  return <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
    <p role="alert" className="min-w-0 text-muted-strong">{title}。{message}</p>
    <Button variant="soft-primary" size="compact" onClick={retry}>{label}</Button>
  </div>;
}
