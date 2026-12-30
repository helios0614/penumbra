import { Fragment, useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";
import { useDisplayNames } from "@/components/identity/useDisplayNames";
import { ArrowLeft, ArrowUpRight, ChevronRight, X } from "lucide-react";
import { PageHeader, PageHeaderAction } from "@/components/ui/page-header";
import { PageScrollArea } from "@/components/ui/page-scroll-area";
import { ToastProvider } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { backSettingsPage, pushSettingsPage, readSettingsPath } from "./settings-navigation";

export interface SettingsPageContext {
  readonly active: boolean;
  readonly previousPageId?: string;
  readonly navigate: (pageId: string) => void;
  readonly goBack: () => void;
}

export interface SettingsPage {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly icon: ComponentType<{ className?: string }>;
  readonly render: (context: SettingsPageContext) => ReactNode;
  readonly summary?: ReactNode;
  readonly headerAction?: ReactNode;
  /** Fill the available height when the page owns its internal scrolling. */
  readonly layout?: "fill";
  /** Adjacent pages with the same group share a heading in the category list. */
  readonly group?: string;
}

const DESKTOP_SETTINGS_MEDIA_QUERY = "(min-width: 768px)";

function matchesDesktopSettingsViewport(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia(DESKTOP_SETTINGS_MEDIA_QUERY).matches
    : false;
}

/** Desktop hosts own the Settings route; categories use history state without storing drafts. */
export function SettingsShell({ pages, onClose }: {
  readonly pages: readonly SettingsPage[];
  readonly onClose?: () => void;
}) {
  const { aiName } = useDisplayNames();
  const [path, setPath] = useState<readonly string[]>(() => typeof window === "undefined" ? [] : readSettingsPath(window.history.state, pages.map(page => page.id)));
  const [isDesktop, setIsDesktop] = useState(matchesDesktopSettingsViewport);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const categoryRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const activeId = path[path.length - 1];
  const previousPageId = path[path.length - 2];
  const pathRef = useRef(path);
  pathRef.current = path;
  const activePage = pages.find(page => page.id === activeId);
  const displayId = activeId ?? (isDesktop ? pages[0]?.id : undefined);
  const displayPage = pages.find(page => page.id === displayId);
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const media = window.matchMedia(DESKTOP_SETTINGS_MEDIA_QUERY);
    setIsDesktop(media.matches);
    const onChange = (event: MediaQueryListEvent) => setIsDesktop(event.matches);
    media.addEventListener?.("change", onChange);
    return () => media.removeEventListener?.("change", onChange);
  }, []);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const pop = () => {
      const previousId = pathRef.current[pathRef.current.length - 1];
      const next = readSettingsPath(window.history.state, pages.map(page => page.id));
      setPath(next);
      requestAnimationFrame(() => {
        if (next.length === 0 && previousId) categoryRefs.current[previousId]?.focus();
        else titleRef.current?.focus();
      });
    };
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, [pages]);
  const changePath = (next: readonly string[]) => {
    if (typeof window !== "undefined") pushSettingsPage(window, next);
    setPath(next);
  };
  const navigate = (pageId: string) => {
    if (!pages.some(page => page.id === pageId) || pageId === displayId) return;
    const base = path.length > 0 ? path : displayId ? [displayId] : [];
    changePath([...base, pageId]);
    requestAnimationFrame(() => titleRef.current?.focus());
  };
  const goBack = () => {
    if (typeof window !== "undefined" && backSettingsPage(window)) return;
    setPath(previous => previous.slice(0, -1));
    requestAnimationFrame(() => {
      if (path.length <= 1 && activeId) categoryRefs.current[activeId]?.focus();
      else titleRef.current?.focus();
    });
  };

  return <ToastProvider viewportRef={viewportRef} mobileClearance={16}>
  <div ref={viewportRef} className="mx-auto flex h-full min-h-0 w-full max-w-5xl flex-col overflow-hidden" aria-labelledby="settings-page-title">
    <PageHeader eyebrow="Settings" title="设置" titleId="settings-page-title"
      description="外观、API 连接、功能分配与服务配置。"
      actions={onClose && <PageHeaderAction onClick={onClose} aria-label="返回桌面"><X aria-hidden="true" /></PageHeaderAction>} />
    <div className="mt-3 flex min-h-0 flex-1 gap-4">
      <aside className={cn("mist-glass min-h-0 w-full shrink-0 rounded-[22px] md:w-52", activePage && "hidden md:block")}>
        <PageScrollArea label="设置分类" topLabel="回到分类顶部" className="h-full" contentClassName="space-y-4 pb-4">
          <nav aria-label="设置分类" className="space-y-1 p-2">
            {pages.map((page, index) => {
              const Icon = page.icon;
              return <Fragment key={page.id}>
                {page.group && page.group !== pages[index - 1]?.group &&
                  <h3 className="px-3 pb-1 pt-3 text-xs font-medium text-muted-foreground">{page.group}</h3>}
                <button ref={element => { categoryRefs.current[page.id] = element; }} type="button"
                  aria-current={displayId === page.id ? "page" : undefined}
                  onClick={() => {
                    if (!(path.length === 0 && displayId === page.id) && (path.length !== 1 || activeId !== page.id)) changePath([page.id]);
                    requestAnimationFrame(() => titleRef.current?.focus());
                  }}
                  className={cn("flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:outline-ring",
                    displayId === page.id ? "bg-primary/12 text-primary-ink" : "text-foreground hover:bg-background/35")}>
                  <Icon className="size-4 shrink-0" />
                  <span className="min-w-0 flex-1"><span className="block font-medium">{page.title}</span>
                    <span className="mt-0.5 block text-xs text-muted-foreground md:hidden">{page.description}</span></span>
                  {page.summary}
                  <ChevronRight className="size-4 shrink-0 md:hidden" aria-hidden="true" />
                </button>
              </Fragment>;
            })}
          </nav>
          <section className="border-t border-border px-3 pt-3" aria-label="其他版本">
            <a href="/legacy" target="_top" aria-describedby="frontend-version-note"
              className="inline-flex min-h-11 items-center gap-1 text-xs font-medium text-primary-ink focus-visible:outline-2 focus-visible:outline-ring">
              {`返回旧版${aiName}`}<ArrowUpRight className="size-3.5" aria-hidden="true" />
            </a>
            <p id="frontend-version-note" className="text-xs leading-relaxed text-muted-foreground">已保存的数据可继续读取；草稿与未保存内容不跨版本保留，生成中的任务可能继续执行。</p>
          </section>
        </PageScrollArea>
      </aside>
      <section className={cn("min-h-0 min-w-0 flex-1 flex-col", activePage ? "flex" : "hidden md:flex")} aria-label="设置页面">
        <div className="mist-glass mb-3 flex shrink-0 items-center gap-2 rounded-2xl px-4 py-2.5 sm:px-5">
          {activePage && <button type="button" onClick={goBack} aria-label={path.length > 1 ? "返回上级设置" : "返回设置分类"}
            className={cn("grid size-9 shrink-0 place-items-center rounded-xl hover:bg-background/40 focus-visible:outline-2 focus-visible:outline-ring", path.length <= 1 && "md:hidden")}><ArrowLeft className="size-4" aria-hidden="true" /></button>}
          <div className="min-w-0 flex-1">
            <h2 ref={titleRef} tabIndex={-1} className="text-sm font-semibold text-foreground outline-none">{displayPage?.title ?? "设置分类"}</h2>
            <p className="text-xs text-muted-foreground">{displayPage?.description ?? "选择分类，查看或调整设置。"}</p>
          </div>
          {displayPage?.headerAction}
        </div>
        {/* Keep appearance mounted; pages with transient credentials mount only while active. */}
        {pages.map(page => page.layout === "fill" ? <div key={page.id} hidden={displayId !== page.id}
          role="region" aria-label={page.title} className="min-h-0 min-w-0 flex-1 overflow-hidden pb-4">
          {page.render({ active: displayId === page.id, previousPageId, navigate, goBack })}
        </div> : <PageScrollArea key={page.id} label={page.title} topLabel={`回到${page.title}顶部`}
          hidden={displayId !== page.id} contentClassName="pb-4" resetKey={displayId === page.id ? page.id : undefined}>
          {page.render({ active: displayId === page.id, previousPageId, navigate, goBack })}
        </PageScrollArea>)}
      </section>
    </div>
  </div>
  </ToastProvider>;
}
