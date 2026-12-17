import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useCopyFeedback } from "@/components/ui/copy-feedback";
import type { GenerationError } from "@/domain/message/message-types";
import { mapMessage } from "@/domain/message";
import { messageWire } from "@/test-fixtures/main-chat-wire";
import { composeVisibleChatMessages } from "@/components/chat-workspace/presentation";
import { Bubble } from "./Bubble";
import { GenerationErrorCard } from "./GenerationErrorCard";
import { presentGenerationError } from "./generation-error-presentation";
import { elements, find, hookSession } from "./test-utils/hook-session";

vi.mock("react", async (importOriginal) => {
  const actual = await importOriginal<typeof React>();
  return {
    ...actual,
    useMemo: vi.fn((factory: () => unknown) => factory()),
    ...Object.fromEntries(
      ["useState", "useRef", "useCallback", "useId", "useEffect", "useLayoutEffect"].map((key) => [
        key,
        vi.fn(actual[key as keyof typeof actual] as never),
      ]),
    ),
  };
});
vi.mock("@/components/ui/copy-feedback", () => ({ useCopyFeedback: vi.fn(() => vi.fn()) }));

afterEach(() => vi.restoreAllMocks());

const bedrock504: GenerationError = Object.freeze({
  id: "err-504",
  text: [
    "[Anthropic API 错误 504] provider_request_failed",
    "上游类型：<nil>",
    "上游信息：Bedrock error: service error (request id: 202612161034265806334118268d9d6p2SaFnoX) (request id: 202612161034264107769528268d9d6DkIaaTv0)",
  ].join("\n"),
  diagnostic: Object.freeze({
    status: 504,
    body_truncated: false,
    body_kind: "json",
    error: {
      error: {
        type: "<nil>",
        message:
          "Bedrock error: service error (request id: 202612161034265806334118268d9d6p2SaFnoX) (request id: 202612161034264107769528268d9d6DkIaaTv0)",
      },
      type: "error",
    },
  }),
});

describe("presentGenerationError", () => {
  it("parses HTTP 504 Bedrock error, separates inline request IDs from summary, omits <nil> type, and preserves full copy text", () => {
    const view = presentGenerationError(bedrock504);

    expect(view.title).toBe("模型服务请求失败");
    expect(view.provider).toBe("Anthropic API");
    expect(view.httpStatus).toBe("504");
    expect(view.errorType).toBeUndefined();
    expect(view.message).toBe("Bedrock error: service error");
    expect(view.hasDetails).toBe(true);
    expect(view.detailItems).toEqual([
      {
        label: "Request ID",
        values: [
          "202612161034265806334118268d9d6p2SaFnoX",
          "202612161034264107769528268d9d6DkIaaTv0",
        ],
        mono: true,
      },
    ]);
    expect(view.rawDiagnosticJson).toBe(JSON.stringify(bedrock504.diagnostic, null, 2));
    expect(view.copyText).toBe(`${bedrock504.text}\n${JSON.stringify(bedrock504.diagnostic, null, 2)}`);
  });

  it("keeps meaningful error type in default summary and deduplicates request/diagnostic IDs in details", () => {
    const error: GenerationError = {
      id: "err-403",
      text: [
        "[Anthropic API 错误 403] provider_request_failed",
        "上游类型：permission_error",
        "上游信息：Adaptive thinking is disabled by this workspace policy.",
        "请求 ID：req-synthetic-1",
        "诊断 ID：diag-synthetic-1",
      ].join("\n"),
      diagnostic: {
        status: 403,
        request_id: "req-synthetic-1",
        diagnostic_id: "diag-synthetic-1",
      },
    };
    const view = presentGenerationError(error);

    expect(view.title).toBe("模型服务请求失败");
    expect(view.provider).toBe("Anthropic API");
    expect(view.httpStatus).toBe("403");
    expect(view.errorType).toBe("permission_error");
    expect(view.message).toBe("Adaptive thinking is disabled by this workspace policy.");
    expect(view.detailItems).toEqual([
      { label: "Request ID", values: ["req-synthetic-1"], mono: true },
      { label: "诊断 ID", values: ["diag-synthetic-1"], mono: true },
    ]);
  });

  it.each([
    ["ConnectError", "读取生成响应"],
    ["ReadTimeout", "等待首包响应"],
    ["RemoteProtocolError", "读取流式响应"],
  ])("presents transport/streaming exception %s and stage without empty placeholders", (exceptionType, stage) => {
    const error: GenerationError = {
      id: `err-${exceptionType}`,
      text: `[请求出错: provider_execution_failed]\n异常类型：${exceptionType}\n异常阶段：${stage}`,
      diagnostic: { request_id: `req-${exceptionType}` },
    };
    const view = presentGenerationError(error);

    expect(view.title).toBe("当前回复生成失败");
    expect(view.provider).toBeUndefined();
    expect(view.httpStatus).toBeUndefined();
    expect(view.errorType).toBeUndefined();
    expect(view.exceptionType).toBe(exceptionType);
    expect(view.stage).toBe(stage);
    expect(view.message).toBeUndefined();
    expect(view.hasDetails).toBe(true);
    expect(view.detailItems).toEqual([
      { label: "Request ID", values: [`req-${exceptionType}`], mono: true },
    ]);
  });

  it("omits details disclosure when no diagnostic IDs or JSON exist", () => {
    const error: GenerationError = {
      id: "err-simple",
      text: "[请求出错: provider_execution_failed]\n异常类型：ReadTimeout\n异常阶段：建立连接",
    };
    const view = presentGenerationError(error);

    expect(view.hasDetails).toBe(false);
    expect(view.detailItems).toEqual([]);
    expect(view.rawDiagnosticJson).toBeUndefined();
  });

  it("preserves full unparseable or multi-line messages without truncation or loss", () => {
    const longReason = `Gateway returned unexpected response line 1.\n${"Detailed cause text. ".repeat(30)}line 2.`;
    const view = presentGenerationError({ id: "err-raw", text: longReason });

    expect(view.title).toBe("当前回复生成失败");
    expect(view.message).toBe(longReason);
    expect(view.hasDetails).toBe(false);
    expect(view.copyText).toBe(longReason);
  });

  it("never empties a message whose only text is an inline request ID", () => {
    const error: GenerationError = {
      id: "err-id-only",
      text: "[Anthropic API 错误 500] provider_request_failed\n上游信息：(request id: req-only-token)",
    };
    const view = presentGenerationError(error);

    expect(view.message).toBe("(request id: req-only-token)");
  });

  it("preserves multi-line upstream messages and unrecognized lines", () => {
    const error: GenerationError = {
      id: "err-multiline",
      text: "[Anthropic API 错误 400] provider_request_failed\n上游信息：First line of upstream cause\nSecond line with extra context",
    };
    const view = presentGenerationError(error);

    expect(view.message).toBe("First line of upstream cause\nSecond line with extra context");
  });
});

const hasAttr = (props: object, key: string) =>
  (props as Record<string, unknown>)[key] !== undefined;

describe("GenerationErrorCard component", () => {
  it("renders summary collapsed by default, toggles details open and closed, and always keeps full copy & footer actions", () => {
    const onRegenerate = vi.fn();
    const onDismiss = vi.fn();
    const expectedCopy = `${bedrock504.text}\n${JSON.stringify(bedrock504.diagnostic, null, 2)}`;

    const session = hookSession(() =>
      GenerationErrorCard({
        error: bedrock504,
        onRegenerate,
        onDismiss,
      }),
    );

    const collapsedTree = session.render();
    expect(vi.mocked(useCopyFeedback)).toHaveBeenLastCalledWith(expectedCopy);

    const toggle = find(collapsedTree, "button", (props) => props["aria-expanded"] !== undefined);
    expect(toggle.props["aria-expanded"]).toBe(false);
    const panel = find(collapsedTree, "div", (props) => hasAttr(props, "data-error-details-panel"));
    expect(panel.props.hidden).toBe(true);

    // Summary area excludes raw JSON and inline request IDs.
    const summary = find(collapsedTree, "div", (props) => hasAttr(props, "data-error-summary"));
    const summaryText = JSON.stringify(summary);
    expect(summaryText).toContain("模型服务请求失败");
    expect(summaryText).toContain("Anthropic API");
    expect(summaryText).toContain("HTTP 504");
    expect(summaryText).toContain("Bedrock error: service error");
    expect(summaryText).not.toContain("202612161034265806334118268d9d6p2SaFnoX");
    expect(summaryText).not.toContain("body_truncated");
    expect(summaryText).not.toContain("<nil>");

    // Footer actions exist in collapsed state.
    const footerCollapsed = find(collapsedTree, "div", (props) => hasAttr(props, "data-error-actions"));
    const footerHtmlCollapsed = JSON.stringify(footerCollapsed);
    expect(footerHtmlCollapsed).toContain("重新生成回复");
    expect(footerHtmlCollapsed).toContain("复制错误信息");
    expect(footerHtmlCollapsed).toContain("移除错误");

    // Expand details.
    (toggle.props.onClick as (() => void) | undefined)?.();
    const expandedTree = session.render();
    expect(vi.mocked(useCopyFeedback)).toHaveBeenLastCalledWith(expectedCopy);

    const expandedToggle = find(expandedTree, "button", (props) => props["aria-expanded"] !== undefined);
    expect(expandedToggle.props["aria-expanded"]).toBe(true);
    const expandedPanel = find(expandedTree, "div", (props) => hasAttr(props, "data-error-details-panel"));
    expect(expandedPanel.props.hidden).toBe(false);
    const panelText = JSON.stringify(expandedPanel);
    expect(panelText).toContain("202612161034265806334118268d9d6p2SaFnoX");
    expect(panelText).toContain("202612161034264107769528268d9d6DkIaaTv0");
    expect(panelText).toContain("body_truncated");
    expect(panelText).toContain("<nil>");

    // Footer actions remain present when expanded.
    const footerExpanded = find(expandedTree, "div", (props) => hasAttr(props, "data-error-actions"));
    const footerHtmlExpanded = JSON.stringify(footerExpanded);
    expect(footerHtmlExpanded).toContain("重新生成回复");
    expect(footerHtmlExpanded).toContain("复制错误信息");
    expect(footerHtmlExpanded).toContain("移除错误");

    // Collapse details back.
    (expandedToggle.props.onClick as (() => void) | undefined)?.();
    const recollapsedTree = session.render();
    expect(find(recollapsedTree, "button", (props) => props["aria-expanded"] !== undefined).props["aria-expanded"]).toBe(false);
    expect(find(recollapsedTree, "div", (props) => hasAttr(props, "data-error-details-panel")).props.hidden).toBe(true);
  });

  it("does not render details toggle when error has no auxiliary diagnostic data", () => {
    const session = hookSession(() =>
      GenerationErrorCard({
        error: { id: "plain", text: "Upstream closed connection unexpectedly" },
        onRegenerate: vi.fn(),
      }),
    );
    const tree = session.render();
    const toggles = elements(tree).filter((el) => el.type === "button" && el.props["aria-expanded"] !== undefined);
    expect(toggles).toHaveLength(0);
    expect(JSON.stringify(tree)).toContain("Upstream closed connection unexpectedly");
  });

  it("renders cleanly for both error-only and body-with-error assistant messages in Bubble", () => {
    const errorOnly = mapMessage(
      messageWire({
        id: "err-only",
        content: "",
        generation_error: bedrock504,
      }),
    );
    const withBody = mapMessage(
      messageWire({
        id: "body-err",
        content: "已生成的正文内容",
        generation_error: bedrock504,
      }),
    );
    const visible = composeVisibleChatMessages([errorOnly, withBody], { kind: "idle" }, "conv_a");
    const errorOnlyHtml = renderToStaticMarkup(<Bubble message={visible[0]} showActions onRegenerate={() => {}} />);
    const withBodyHtml = renderToStaticMarkup(<Bubble message={visible[1]} showActions onRegenerate={() => {}} />);

    expect(errorOnlyHtml).toContain('aria-label="生成错误"');
    expect(errorOnlyHtml).not.toContain("data-message-empty");
    expect(errorOnlyHtml).toContain("HTTP 504");
    expect(errorOnlyHtml).toContain("错误详情");

    const bodySlice = withBodyHtml.slice(withBodyHtml.indexOf("data-message-body"), withBodyHtml.indexOf('aria-label="生成错误"'));
    expect(bodySlice).toContain("已生成的正文内容");
    expect(bodySlice).not.toContain("Bedrock error");
    expect(withBodyHtml).toContain("Bedrock error: service error");
  });
});
