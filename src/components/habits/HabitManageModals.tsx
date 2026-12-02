import { useEffect, useState } from "react";
import { ArrowDown, ArrowUp, LoaderCircle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Habit } from "@/domain/habits/habits-types";
import { habitColorStyle } from "./habits-colors";
import { formatRuleSummary } from "./habits-format";
import { HabitIcon } from "./habits-icons";
import { HabitResponsiveSheet } from "./HabitResponsiveSheet";

interface HabitOrderModalProps {
  readonly open: boolean;
  readonly habits: readonly Habit[];
  readonly busy: boolean;
  readonly error: string | null;
  readonly onClose: () => void;
  readonly onSave: (habitIds: readonly string[]) => void;
}

export function HabitOrderModal({
  open,
  habits,
  busy,
  error,
  onClose,
  onSave,
}: HabitOrderModalProps) {
  const [ordered, setOrdered] = useState<readonly Habit[]>(habits);

  useEffect(() => {
    setOrdered(habits);
  }, [habits]);

  function move(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= ordered.length) return;
    setOrdered((current) => {
      const next = [...current];
      const [item] = next.splice(index, 1);
      next.splice(target, 0, item);
      return next;
    });
  }

  return (
    <HabitResponsiveSheet
      open={open}
      busy={busy}
      closeLabel="关闭排序管理"
      onClose={onClose}
      title="排序管理"
      description="调整进行中习惯的展示顺序。"
      footer={
        <>
          <Button type="button" variant="ghost" size="comfortable" disabled={busy} onClick={onClose}>
            取消
          </Button>
          <Button
            type="button"
            size="comfortable"
            loading={busy}
            disabled={ordered.length === 0}
            onClick={() => onSave(ordered.map((item) => item.id))}
          >
            保存顺序
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {error && (
          <p className="rounded-xl bg-destructive-subtle px-3 py-2 text-xs leading-5 text-destructive-foreground" role="alert">
            {error}
          </p>
        )}

        {ordered.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">暂无进行中的习惯可排序。</p>
        ) : (
          <ul className="space-y-2" aria-label="习惯排序列表">
            {ordered.map((habit, index) => (
              <li
                key={habit.id}
                className="habit-scope flex items-center justify-between gap-2.5 rounded-2xl border border-border bg-background/40 px-3 py-2"
                style={habitColorStyle(habit.color)}
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span className="habit-icon-badge grid size-8 shrink-0 place-items-center rounded-[10px]">
                    <HabitIcon icon={habit.icon} className="size-4" />
                  </span>
                  <span className="truncate text-sm font-medium text-foreground">{habit.name}</span>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={busy || index === 0}
                    aria-label={`上移 ${habit.name}`}
                    onClick={() => move(index, -1)}
                  >
                    <ArrowUp className="size-4" aria-hidden="true" />
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    disabled={busy || index === ordered.length - 1}
                    aria-label={`下移 ${habit.name}`}
                    onClick={() => move(index, 1)}
                  >
                    <ArrowDown className="size-4" aria-hidden="true" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </HabitResponsiveSheet>
  );
}

interface HabitArchivedModalProps {
  readonly open: boolean;
  readonly loading: boolean;
  readonly habits: readonly Habit[];
  readonly error: string | null;
  readonly restoringId: string | null;
  readonly onClose: () => void;
  readonly onRetry: () => void;
  readonly onOpenDetail: (habitId: string) => void;
  readonly onRestore: (habit: Habit) => void;
}

export function HabitArchivedModal({
  open,
  loading,
  habits,
  error,
  restoringId,
  onClose,
  onRetry,
  onOpenDetail,
  onRestore,
}: HabitArchivedModalProps) {
  return (
    <HabitResponsiveSheet
      open={open}
      busy={restoringId !== null}
      closeLabel="关闭已归档习惯"
      onClose={onClose}
      title="已归档习惯"
      description="点击可查看详情与历史记录，或随时恢复到首页。"
    >
      <div className="space-y-3">
        {loading && habits.length === 0 && (
          <p className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground" role="status">
            <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
            正在读取已归档习惯…
          </p>
        )}

        {error && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-destructive-subtle px-3 py-2 text-xs text-destructive-foreground">
            <p role="alert" className="min-w-0 flex-1">{error}</p>
            <Button type="button" variant="soft-primary" size="compact" onClick={onRetry}>
              重试
            </Button>
          </div>
        )}

        {!loading && !error && habits.length === 0 && (
          <p className="py-6 text-center text-sm text-muted-foreground">暂无已归档习惯。</p>
        )}

        {habits.length > 0 && (
          <ul className="space-y-2" aria-label="已归档习惯列表">
            {habits.map((habit) => {
              const restoring = restoringId === habit.id;
              return (
                <li
                  key={habit.id}
                  className="habit-scope flex items-center justify-between gap-2.5 rounded-2xl border border-border bg-background/40 px-3 py-2.5"
                  style={habitColorStyle(habit.color)}
                >
                  <button
                    type="button"
                    onClick={() => onOpenDetail(habit.id)}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
                    aria-label={`查看已归档习惯 ${habit.name} 详情`}
                  >
                    <span className="habit-icon-badge grid size-9 shrink-0 place-items-center rounded-[12px]">
                      <HabitIcon icon={habit.icon} className="size-4" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-foreground">{habit.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {formatRuleSummary(habit, habit.rule)}
                      </span>
                    </span>
                  </button>
                  <Button
                    type="button"
                    variant="soft-primary"
                    size="compact"
                    loading={restoring}
                    disabled={restoringId !== null && !restoring}
                    onClick={() => onRestore(habit)}
                  >
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                    恢复
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </HabitResponsiveSheet>
  );
}
