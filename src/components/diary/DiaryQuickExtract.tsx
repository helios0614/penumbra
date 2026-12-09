import { useEffect, useRef } from "react";
import type { ArchivedDiary } from "@/domain/diary";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { DiaryExtractionPreview } from "./DiaryExtractionPreview";
import { useDiaryExtraction } from "./useDiaryExtraction";

export function DiaryQuickExtract({ entryId, date, onSaved }: { readonly entryId?: string; readonly date: string; readonly onSaved: (entry: ArchivedDiary) => void }) {
  const extraction = useDiaryExtraction(onSaved);
  const toast = useToast(`diary-extract:${entryId ?? ""}:${date}`);
  const lastError = useRef<string | null>(null);
  useEffect(() => { extraction.controller?.reset(); lastError.current = null; }, [extraction.controller, entryId, date]);
  useEffect(() => {
    const error = !extraction.state.preview ? extraction.state.error : null;
    if (error && error !== lastError.current) {
      toast.show({ type: "error", text: error, dedupeKey: `diary-extract:${entryId ?? ""}:${date}` });
    }
    lastError.current = error;
  }, [extraction.state.error, extraction.state.preview, entryId, date, toast]);
  if (!entryId) return null;
  return <>
    <Button type="button" variant="soft-primary" size="comfortable" className="min-w-0 shrink px-3 text-xs font-normal" disabled={!extraction.controller || extraction.state.busy} onClick={() => void extraction.controller?.quickExtract(entryId, date)}>
      {extraction.state.busy ? "正在提取…" : "提取日记"}
    </Button>
    <DiaryExtractionPreview {...extraction} />
  </>;
}
