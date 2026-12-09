import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Pencil, Trash2 } from "lucide-react";
import { ResourceAction, ResourceRow } from "./ResourceList";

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
    const html = renderToStaticMarkup(<ResourceAction icon={Trash2} label="删除" danger />);
    expect(html).toContain("-mx-2");
    expect(html).toContain("px-2");
    expect(html).toContain("text-destructive-foreground");
    expect(html).toContain("hover:text-destructive-foreground");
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
