import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { SettingsView } from "./SettingsView";

describe("Settings page structure", () => {
  it("retains the shared glass header and separates categories from page containers", () => {
    const html = renderToStaticMarkup(<SettingsView onBack={vi.fn()} />);
    expect(html).toContain('data-slot="page-header"');
    expect(html).toContain('aria-label="返回桌面"');
    expect(html).toContain('aria-label="设置分类"');
    expect(html).toContain("主题、头像与桌面壁纸");
    expect(html).toContain("高级设置");
    expect(html).not.toContain("系统状态");
    expect(html).toContain("界面外观");
    expect(html).toContain("桌面背景");
    expect(html).not.toContain("运行状态概览");
    expect(html).not.toContain("日历设置");
    expect(html).not.toContain("后续开放");
    expect(html).toContain("MCP 服务");
    expect(html).not.toContain("MCP 工具（独立页面）");
    expect(html).toContain("API 与连接");
    expect(html).not.toContain("Session、模型目录");
  });
  it("omits only desktop close when there is no host callback", () => {
    const html = renderToStaticMarkup(<SettingsView />);
    expect(html).not.toContain('aria-label="返回桌面"');
    expect(html).toContain("返回旧版AI");
  });
  it("aligns the desktop shell container width with DesktopAppView (max-w-5xl)", () => {
    const html = renderToStaticMarkup(<SettingsView onBack={vi.fn()} />);
    const root = html.match(/<div[^>]*aria-labelledby="settings-page-title"[^>]*>/)?.[0];
    expect(root).toContain("max-w-5xl");
    expect(root).not.toContain("max-w-6xl");
  });
  it("mounts one anchored ToastProvider in SettingsShell and routes page-level transient notices to Toast", () => {
    const shell = readFileSync(new URL("./SettingsShell.tsx", import.meta.url), "utf8");
    expect(shell).toContain("<ToastProvider viewportRef={viewportRef} mobileClearance={16}>");
    for (const subpage of [
      "./web/WebSettingsPage.tsx",
      "./speech/SpeechSettingsPage.tsx",
      "./music/MusicSettingsPage.tsx",
      "./embedding/EmbeddingSettingsPage.tsx",
    ]) {
      expect(readFileSync(new URL(subpage, import.meta.url), "utf8"), subpage).not.toContain("<ToastProvider");
    }
    for (const page of [
      "./connections/ConnectionsList.tsx",
      "./features/FeatureBindingsPage.tsx",
      "./mcp/MCPPage.tsx",
      "./mcp/MCPAdvanced.tsx",
      "./SettingsAppearance.tsx",
    ]) {
      expect(readFileSync(new URL(page, import.meta.url), "utf8"), page).toContain("useToast(");
    }
    expect(readFileSync(new URL("./connections/ConnectionsList.tsx", import.meta.url), "utf8")).not.toContain("const [notice, setNotice]");
    expect(readFileSync(new URL("./features/FeatureBindingsPage.tsx", import.meta.url), "utf8")).not.toContain("const [notice, setNotice]");
    expect(readFileSync(new URL("./mcp/MCPPage.tsx", import.meta.url), "utf8")).not.toContain("const [counts, setCounts] = useState<ReadonlyMap<string, MCPTool[] | null>>(() => new Map()), [notice, setNotice]");
    expect(readFileSync(new URL("./mcp/MCPAdvanced.tsx", import.meta.url), "utf8")).not.toContain("[notice, setNotice]");
    expect(readFileSync(new URL("./SettingsAppearance.tsx", import.meta.url), "utf8")).not.toContain("const [saveError, setSaveError]");
  });
});
