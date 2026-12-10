import { useState, type PointerEvent, type RefObject } from "react";
import {
  ChevronDown,
  ChevronRight,
  ExternalLink,
  LoaderCircle,
  Maximize2,
  Minimize2,
  Minus,
  MoreHorizontal,
  PanelLeft,
  Pin,
  Plus,
  Search,
  SlidersHorizontal,
} from "lucide-react";

import { PenumbraMark } from "@/assets/icons/PenumbraMark";
import type { ChatConversationItemViewModel } from "@/components/chat-workspace/presentation";
import type { ChatSettingsUi } from "@/components/chat-workspace/useChatSettings";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { ChatSettingsContent } from "./ChatRequestParametersMenu";
import type { FloatingChatChromeProps } from "./floating-chat-types";

interface FloatingChatHeaderProps {
  readonly floating: FloatingChatChromeProps;
  readonly title: string;
  readonly selectedConversationId?: string | null;
  readonly conversations?: readonly ChatConversationItemViewModel[];
  readonly onSelectConversation?: (id: string) => void;
  readonly onCreateConversation?: () => void;
  readonly navigationDisabled?: boolean;
  readonly creatingConversation?: boolean;
  readonly pendingConversationId?: string | null;
  readonly executionActive?: boolean;
  readonly modelLabel?: string | null;
  readonly sidebarOpen?: boolean;
  readonly onToggleSidebar?: () => void;
  readonly searchOpen?: boolean;
  readonly searchDisabled?: boolean;
  readonly searchTriggerRef?: RefObject<HTMLButtonElement | null>;
  readonly onToggleSearch?: () => void;
  readonly chatSettings?: ChatSettingsUi;
  readonly settingsDisabled?: boolean;
}

export function FloatingChatHeader({
  floating,
  title,
  selectedConversationId,
  conversations = [],
  onSelectConversation,
  onCreateConversation,
  navigationDisabled = false,
  creatingConversation = false,
  pendingConversationId = null,
  executionActive = false,
  modelLabel,
  sidebarOpen = false,
  onToggleSidebar,
  searchOpen = false,
  searchDisabled = false,
  searchTriggerRef,
  onToggleSearch,
  chatSettings,
  settingsDisabled = false,
}: FloatingChatHeaderProps) {
  const [switcherOpen, setSwitcherOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [paramsExpanded, setParamsExpanded] = useState(false);
  const isFull = floating.mode === "full";
  const canSwitch = conversations.length > 0 && !!onSelectConversation;

  const handleHeaderPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || !floating.onStartDragging) return;
    if ((event.target as HTMLElement).closest("button, a, input, [role='button']")) return;
    floating.onStartDragging();
  };

  const handleMoreOpenChange = (open: boolean) => {
    setMoreOpen(open);
    if (!open) setParamsExpanded(false);
    else if (paramsExpanded) void chatSettings?.controller.open();
  };

  const toggleParams = () => {
    const next = !paramsExpanded;
    setParamsExpanded(next);
    if (next) void chatSettings?.controller.open();
  };

  return (
    <header
      className="floating-chat-header"
      data-floating-drag-region=""
      onPointerDown={handleHeaderPointerDown}
    >
      {isFull && onToggleSidebar && (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="floating-chat-icon-btn shrink-0"
          data-active-ai={sidebarOpen || undefined}
          onClick={onToggleSidebar}
          aria-label={sidebarOpen ? "收起会话列表" : "展开会话列表"}
          aria-expanded={sidebarOpen}
          title={sidebarOpen ? "收起会话列表" : "展开会话列表"}
        >
          <PanelLeft className="size-3.5" aria-hidden="true" />
        </Button>
      )}

      {canSwitch ? (
        <Popover open={switcherOpen} onOpenChange={setSwitcherOpen}>
          <PopoverTrigger
            render={
              <button
                type="button"
                className="flex min-w-0 max-w-[190px] items-center gap-1.5 rounded-lg px-1.5 py-1 text-left transition-colors hover:bg-foreground/5 focus-visible:outline-2 focus-visible:outline-primary sm:max-w-[240px]"
                aria-label="切换会话"
                title="点击切换会话"
              />
            }
          >
            <PenumbraMark className="size-4.5 shrink-0" />
            <span className="truncate text-[13px] font-semibold text-foreground">{title}</span>
            <span
              className="floating-chat-presence"
              data-active={executionActive || undefined}
              aria-hidden="true"
            />
            <ChevronDown className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
          </PopoverTrigger>
          <PopoverContent align="start" sideOffset={6} className="floating-header-popover flex flex-col gap-0.5">
            <PopoverTitle className="px-2 py-1 text-[11px] font-medium text-muted-foreground">
              切换会话
            </PopoverTitle>
            <div className="scrollbar-none max-h-60 space-y-0.5 overflow-y-auto overscroll-contain">
              {conversations.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  disabled={navigationDisabled || item.isPending}
                  aria-current={item.isSelected ? "page" : undefined}
                  onClick={() => {
                    setSwitcherOpen(false);
                    onSelectConversation(item.id);
                  }}
                  className={cn(
                    "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors",
                    item.isSelected
                      ? "bg-primary/10 font-medium text-foreground"
                      : "text-foreground/85 hover:bg-foreground/5",
                  )}
                >
                  <span
                    className={cn(
                      "size-1.5 shrink-0 rounded-full",
                      item.isSelected ? "bg-primary" : "bg-border-strong",
                    )}
                    aria-hidden="true"
                  />
                  <span className="min-w-0 flex-1 truncate">{item.title}</span>
                </button>
              ))}
            </div>
            {onCreateConversation && (
              <>
                <div className="my-1 h-px bg-border" />
                <button
                  type="button"
                  disabled={navigationDisabled || creatingConversation}
                  onClick={() => {
                    setSwitcherOpen(false);
                    onCreateConversation();
                  }}
                  className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs text-primary-ink transition-colors hover:bg-primary/10 disabled:opacity-50"
                >
                  {creatingConversation ? (
                    <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Plus className="size-3.5" aria-hidden="true" />
                  )}
                  <span>新建会话</span>
                </button>
              </>
            )}
          </PopoverContent>
        </Popover>
      ) : (
        <div className="flex min-w-0 items-center gap-1.5 px-1">
          <PenumbraMark className="size-4.5 shrink-0" />
          <span className="truncate text-[13px] font-semibold text-foreground">{title}</span>
        </div>
      )}

      {isFull && modelLabel && (
        <span
          className="hidden max-w-[140px] truncate rounded-full border border-border bg-foreground/4 px-2 py-0.5 text-[11px] text-muted-strong sm:inline-block"
          title={`当前模型：${modelLabel}`}
        >
          {modelLabel}
        </span>
      )}

      <div className="floating-chat-drag-handle" aria-hidden="true">
        <span className="floating-chat-drag-grip" />
      </div>

      {pendingConversationId && (
        <LoaderCircle
          className="size-3.5 shrink-0 animate-spin text-muted-foreground motion-reduce:animate-none"
          aria-label="正在切换会话"
        />
      )}

      <div className="flex shrink-0 items-center gap-0.5">
        {isFull && onToggleSearch && (
          <Button
            ref={searchTriggerRef}
            type="button"
            variant="ghost"
            size="icon-xs"
            className="floating-chat-icon-btn"
            data-active-ai={searchOpen || undefined}
            disabled={searchDisabled}
            onClick={onToggleSearch}
            aria-label="搜索聊天历史"
            title="搜索聊天历史"
          >
            <Search className="size-3.5" aria-hidden="true" />
          </Button>
        )}

        {isFull && (
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            className="floating-chat-icon-btn"
            onClick={() => floating.onOpenMain(selectedConversationId ?? undefined)}
            aria-label="打开应用主窗口"
            title="打开应用主窗口"
          >
            <ExternalLink className="size-3.5" aria-hidden="true" />
          </Button>
        )}

        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="floating-chat-icon-btn"
          data-active={floating.topmost || undefined}
          aria-pressed={floating.topmost}
          onClick={floating.onToggleTopmost}
          aria-label={floating.topmost ? "取消窗口置顶" : "窗口置顶"}
          title={floating.topmost ? "窗口已置顶（点击取消）" : "置顶窗口"}
        >
          <Pin className="size-3.5" aria-hidden="true" />
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="floating-chat-icon-btn"
          onClick={floating.onToggleMode}
          aria-label={isFull ? "切换到简洁模式" : "切换到完整模式"}
          title={isFull ? "切换到简洁模式" : "切换到完整模式"}
        >
          {isFull ? (
            <Minimize2 className="size-3.5" aria-hidden="true" />
          ) : (
            <Maximize2 className="size-3.5" aria-hidden="true" />
          )}
        </Button>

        <Popover open={moreOpen} onOpenChange={handleMoreOpenChange}>
          <PopoverTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                className="floating-chat-icon-btn"
                aria-label="更多操作"
                title="更多操作"
              />
            }
          >
            <MoreHorizontal className="size-3.5" aria-hidden="true" />
          </PopoverTrigger>
          <PopoverContent align="end" sideOffset={6} className="floating-header-popover flex flex-col gap-0.5">
            <PopoverTitle className="sr-only">悬浮窗更多操作</PopoverTitle>
            {!isFull && onToggleSearch && (
              <button
                type="button"
                disabled={searchDisabled}
                onClick={() => {
                  setMoreOpen(false);
                  onToggleSearch();
                }}
                className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-foreground transition-colors hover:bg-foreground/5 disabled:opacity-50"
              >
                <Search className="size-3.5 text-muted-foreground" aria-hidden="true" />
                <span>搜索本会话</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setMoreOpen(false);
                floating.onOpenMain(selectedConversationId ?? undefined);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-foreground transition-colors hover:bg-foreground/5"
            >
              <ExternalLink className="size-3.5 text-muted-foreground" aria-hidden="true" />
              <span>打开 Penumbra 主窗口</span>
            </button>
            {chatSettings && (
              <>
                <div className="my-1 h-px bg-border" />
                <button
                  type="button"
                  disabled={settingsDisabled || !chatSettings.state.scope}
                  aria-expanded={paramsExpanded}
                  onClick={toggleParams}
                  className="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs text-foreground transition-colors hover:bg-foreground/5 disabled:opacity-50"
                >
                  <span className="flex items-center gap-2">
                    <SlidersHorizontal className="size-3.5 text-muted-foreground" aria-hidden="true" />
                    <span>聊天参数与快捷键</span>
                  </span>
                  <ChevronRight
                    className={cn(
                      "size-3.5 text-muted-foreground transition-transform duration-150",
                      paramsExpanded && "rotate-90",
                    )}
                    aria-hidden="true"
                  />
                </button>
                {paramsExpanded && (
                  <div className="mt-1 max-h-64 overflow-y-auto border-t border-border/60 pt-1">
                    <ChatSettingsContent settings={chatSettings} disabled={settingsDisabled} />
                  </div>
                )}
              </>
            )}
          </PopoverContent>
        </Popover>

        <span className="mx-0.5 h-3.5 w-px bg-border" aria-hidden="true" />

        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="floating-chat-icon-btn"
          onClick={floating.onHide}
          aria-label="收起悬浮窗"
          title="收起悬浮窗"
        >
          <Minus className="size-3.5" aria-hidden="true" />
        </Button>
      </div>
    </header>
  );
}
