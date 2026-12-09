import { Button } from "@/components/ui/button";
import { LoadingStatus } from "@/components/ui/skeleton";

export function Loading({ children }: { readonly children: string }) {
  return <LoadingStatus label={children} />;
}

export function ReadError({ title, message, retry, label }: {
  readonly title: string; readonly message: string; readonly retry: () => void; readonly label: string;
}) {
  return <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm">
    <p role="alert" className="min-w-0 text-muted-strong">{title}。{message}</p>
    <Button variant="soft-primary" size="compact" onClick={retry}>{label}</Button>
  </div>;
}
