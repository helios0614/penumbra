import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Pencil, Trash2 } from "lucide-react";
import { FeatureSelectionSummary } from "./features/FeatureBindingSummary";
import { ResourceAction, ResourceField, ResourceRow } from "./ResourceList";

describe("Settings resource list and editor style contracts", () => {
  it("renders feedback even while collapsed and gives two-line rows extra vertical padding", () => {
    const collapsed = renderToStaticMarkup(
      <ResourceRow
        title="Synthetic Connection"
        expanded={false}
        onToggle={vi.fn()}
        toggleLabel="展开连接"
        detailsLabel="详情"
        controls={<ResourceAction icon={Pencil} iconOnly label="编辑" />}
        feedback={<p role="status">凭据状态已变化</p>}
      >
        <p>hidden detail</p>
      </ResourceRow>,
    );
    expect(collapsed).toContain('data-resource-feedback="true"');
    expect(collapsed).toContain("凭据状态已变化");
    expect(collapsed).not.toContain("hidden detail");

    const twoLine = renderToStaticMarkup(
      <ResourceRow
        title="Synthetic MCP"
        description="服务器已停用 · 凭据已配置"
        expanded={false}
        onToggle={vi.fn()}
        toggleLabel="详情"
        detailsLabel="详情"
        controls={<span />}
      >
        <p>detail</p>
      </ResourceRow>,
    );
    expect(twoLine).toContain("py-2.5");
  });

  it("keeps danger actions readable on hover without clipping horizontal padding", () => {
    const html = renderToStaticMarkup(<ResourceAction icon={Trash2} label="删除" danger className="ml-auto" />);
    expect(html).toContain("ml-auto");
    expect(html).toContain("min-h-7");
    expect(html).toContain("px-2");
    expect(html).toContain("text-destructive-foreground");
    expect(html).toContain("hover:text-destructive-foreground");
  });

  it("left-aligns expanded detail fields with inline-wrapping credential actions and responsive feature summaries", () => {
    const fieldHtml = renderToStaticMarkup(
      <dl>
        <ResourceField label="凭据" actions={<ResourceAction icon={Pencil} iconOnly compactIcon label="查看" />}>
          已配置 · ••••1234
        </ResourceField>
      </dl>,
    );
    expect(fieldHtml).toContain("text-left");
    expect(fieldHtml).not.toContain("text-right");
    expect(fieldHtml).toContain("flex-wrap items-center");
    expect(fieldHtml).toContain("-my-1");

    const summaryHtml = renderToStaticMarkup(
      <FeatureSelectionSummary
        selection={{ connection_id: "a", protocol: "anthropic_messages", model: "claude-opus-4-6-thinking" }}
        connectionName="55"
      />,
    );
    expect(summaryHtml).toContain("flex-col");
    expect(summaryHtml).toContain("sm:flex-row");
    expect(summaryHtml).toContain("max-w-full");
    expect(summaryHtml.indexOf("claude-opus-4-6-thinking")).toBeLessThan(summaryHtml.indexOf("55 · Anthropic"));
  });

  it("avoids undefined warning-ink tokens and aligns form AppSelect typography across the three settings areas", () => {
    const files = [
      "connections/ConnectionsList.tsx",
      "connections/ConnectionDetail.tsx",
      "connections/ConnectionProbe.tsx",
      "connections/ConnectionDeleteDialog.tsx",
      "connections/ConnectionReferences.tsx",
      "connections/ConnectionShared.tsx",
      "features/FeatureBindingsPage.tsx",
      "features/FeatureBindingDialog.tsx",
      "mcp/MCPPage.tsx",
      "mcp/MCPAdvanced.tsx",
      "mcp/MCPServerEditor.tsx",
      "mcp/MCPShared.tsx",
      "mcp/MCPConfirmDialog.tsx",
      "mcp/MCPTestDialog.tsx",
      "mcp/MCPTools.tsx",
    ];
    for (const file of files) {
      const source = readFileSync(new URL(file, import.meta.url), "utf8");
      expect(source, file).not.toContain("text-warning-ink");
      expect(source, file).not.toMatch(/\btext-warning(?!-foreground)\b/);
    }
    for (const file of [
      "connections/ConnectionDetail.tsx",
      "connections/ConnectionProbe.tsx",
      "features/FeatureBindingDialog.tsx",
      "mcp/MCPServerEditor.tsx",
    ]) {
      const source = readFileSync(new URL(file, import.meta.url), "utf8");
      expect(source, file).toContain('className="text-sm text-foreground"');
      expect(source, file).toMatch(/contentClassName="[^"]*\btext-sm\b[^"]*"/);
    }
  });
});
