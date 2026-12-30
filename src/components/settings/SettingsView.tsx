import { lazy, Suspense, useState } from "react";
import { ArrowUpRight, Cable, Database, Globe, LogOut, Mic, Music, Palette, ShieldCheck, SlidersHorizontal, Workflow, Plug } from "lucide-react";
import { getDesktopRealtimeBridge } from "@/application/realtime/desktop-realtime";
import { Button } from "@/components/ui/button";
import { Skeleton, SkeletonRegion } from "@/components/ui/skeleton";
import { SettingsAdvanced } from "./SettingsAdvanced";
import { SettingsAppearance } from "./SettingsAppearance";
import { SettingsShell, type SettingsPage } from "./SettingsShell";
import { ProxyServicePage, ProxyServiceSummary, useProxyServiceStatus } from "./ProxyServicePage";
const ConnectionsList = lazy(() => import("./connections/ConnectionsList").then(module => ({ default: module.ConnectionsList })));
const FeatureBindingsPage = lazy(() => import("./features/FeatureBindingsPage").then(module => ({ default: module.FeatureBindingsPage })));

const WebSettingsPage = lazy(() => import("./web/WebSettingsPage").then(module => ({ default: module.WebSettingsPage })));
const SpeechSettingsPage = lazy(() => import("./speech/SpeechSettingsPage").then(module => ({ default: module.SpeechSettingsPage })));
const MusicSettingsPage = lazy(() => import("./music/MusicSettingsPage").then(module => ({ default: module.MusicSettingsPage })));
const EmbeddingSettingsPage = lazy(() => import("./embedding/EmbeddingSettingsPage").then(module => ({ default: module.EmbeddingSettingsPage })));
const MCPPage = lazy(() => import("./mcp/MCPPage").then(module => ({ default: module.MCPPage })));

function SettingsPageSkeleton({ label, fill = false }: { readonly label: string; readonly fill?: boolean }) {
  return (
    <SkeletonRegion
      label={label}
      className={`mist-glass divide-y divide-border/60 rounded-[22px] bg-background/70! dark:bg-background/50! ${fill ? "flex h-full min-h-0 flex-col overflow-hidden" : ""}`}
    >
      <div className="flex items-center justify-between gap-3 px-4 py-4 sm:px-5">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-8 w-24 rounded-xl" />
      </div>
      {[0, 1, 2, 3].map((row) => (
        <div key={row} className="space-y-2 px-4 py-3.5 sm:px-5">
          <div className="flex items-center justify-between gap-4">
            <Skeleton className="h-3.5 w-32" />
            <Skeleton className="h-3 w-16" />
          </div>
          <Skeleton className="h-3 w-48" />
        </div>
      ))}
    </SkeletonRegion>
  );
}

export function SettingsView({ onBack }: { onBack?: () => void }) {
  const desktop = getDesktopRealtimeBridge();
  const proxyStatus = useProxyServiceStatus();
  const pages: readonly SettingsPage[] = [
    { id: "appearance", title: "外观", description: "主题、头像与桌面壁纸", icon: Palette,
      render: () => <SettingsAppearance /> },
    { id: "connections", title: "API 与连接", description: "连接、凭据与单次测试", icon: Cable, layout: "fill",
      render: ({ active }) => active ? <Suspense fallback={<SettingsPageSkeleton label="正在读取连接…" fill />}>
        <ConnectionsList />
      </Suspense> : null },
    { id: "features", title: "模型与任务分配", description: "各项功能的模型分配与生效范围", icon: Workflow, layout: "fill",
      render: ({ active, navigate, previousPageId }) => active ? <Suspense fallback={<SettingsPageSkeleton label="正在读取功能分配…" fill />}><FeatureBindingsPage onManageConnections={() => navigate("connections")} focusUsage={previousPageId === "web" ? "web_compression" : undefined} /></Suspense> : null },
    { id: "mcp", title: "MCP 服务", description: "服务器、凭据、工具与高级设置", icon: Plug, layout: "fill",
      render: ({ active }) => active ? <Suspense fallback={<SettingsPageSkeleton label="正在读取 MCP…" fill />}><MCPPage /></Suspense> : null },
    { id: "advanced", title: "高级设置", description: "缓存配置与服务端保活", icon: SlidersHorizontal,
      render: ({ active }) => active ? <SettingsAdvanced /> : null },
    ...(desktop?.logout ? [{
      id: "desktop-account", title: "当前账号", description: "退出此客户端的登录", icon: LogOut,
      render: ({ active }: Parameters<SettingsPage["render"]>[0]) => active ? <DesktopAccount logout={() => desktop.logout!()} /> : null,
    }] : []),
    { id: "web", title: "Web 服务", description: "联网访问、搜索凭据与网页内容压缩", icon: Globe, group: "服务集成",
      render: ({ active, navigate }) => active ? <Suspense fallback={<SettingsPageSkeleton label="正在打开 Web 服务…" />}>
        <WebSettingsPage onManageCompression={() => navigate("features")} />
      </Suspense> : null },
    { id: "speech", title: "语音服务", description: "语音合成与语音识别配置", icon: Mic, group: "服务集成",
      render: ({ active }) => active ? <Suspense fallback={<SettingsPageSkeleton label="正在打开语音服务…" />}>
        <SpeechSettingsPage />
      </Suspense> : null },
    { id: "music", title: "Music 服务", description: "网易云音乐凭据与最近登录结果", icon: Music, group: "服务集成",
      render: ({ active }) => active ? <Suspense fallback={<SettingsPageSkeleton label="正在打开 Music 服务…" />}>
        <MusicSettingsPage />
      </Suspense> : null },
    { id: "embedding", title: "Embedding 服务", description: "API 地址、只读模型与凭据", icon: Database, group: "服务集成",
      render: ({ active }) => active ? <Suspense fallback={<SettingsPageSkeleton label="正在打开 Embedding 服务…" />}>
        <EmbeddingSettingsPage />
      </Suspense> : null },
    { id: "proxy-service", title: "代理服务", description: "健康状态与应急操作", icon: ShieldCheck, layout: "fill",
      summary: <ProxyServiceSummary state={proxyStatus.state} />,
      headerAction: proxyStatus.url && <a href={proxyStatus.url} target="_blank" rel="noopener noreferrer"
        className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-xl px-2 text-sm font-medium whitespace-nowrap text-primary-ink hover:bg-background/35 focus-visible:outline-2 focus-visible:outline-ring">
        独立打开 <ArrowUpRight className="size-4" aria-hidden="true" />
      </a>,
      render: ({ active }) => active ? <ProxyServicePage status={proxyStatus} /> : null },
  ];
  return <SettingsShell pages={pages} onClose={onBack} />;
}

function DesktopAccount({ logout }: { readonly logout: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const handleLogout = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await logout();
    } catch {
      setBusy(false);
      setFailed(true);
    }
  };
  return (
    <div className="space-y-3">
      <Button variant="outline" disabled={busy} onClick={() => { void handleLogout(); }}>
        {busy ? "正在退出…" : "退出当前账号"}
      </Button>
      {failed && <p role="alert" className="text-sm text-destructive">退出登录失败，请重试。</p>}
    </div>
  );
}

export default SettingsView;
