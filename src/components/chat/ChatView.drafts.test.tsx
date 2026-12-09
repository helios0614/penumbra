import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatWorkspaceView } from "./ChatView";
import { ChatShell } from "./ChatShell";
import { Sender } from "./Sender";
import { AttachmentDrafts, AttachmentDrop, AttachmentPicker } from "./AttachmentDrafts";
import { SubmissionRecovery } from "./SubmissionRecovery";
import { BubbleList } from "./BubbleList";
import { find, hookSession } from "./test-utils/hook-session";
import type { ChatWorkspaceControllerState } from "@/components/chat-workspace";
import type { ChatSendState } from "@/application/chat-send";
import { uploadMedia } from "@/domain/media/media-client";
import { executionReader } from "@/test-fixtures/chat-execution";
import { encodeChatExecutionId } from "@/application/chat-execution";
import { mapMessage } from "@/domain/message";
import { optionIds, questionId, questionMessageWire } from "@/test-fixtures/question-wire";

vi.mock("react", async original => {
  const actual = await original<typeof React>();
  return { ...actual, ...Object.fromEntries(["useState", "useRef", "useCallback", "useId", "useEffect", "useLayoutEffect", "useSyncExternalStore"].map(key => [key, vi.fn(actual[key as keyof typeof actual] as never)])) };
});
vi.mock("@/components/ui/toast", () => ({
  useToast: () => ({ show: vi.fn(), clear: vi.fn(), dismiss: vi.fn() }),
  useFeedbackToast: vi.fn(),
}));
vi.mock("@/domain/media/media-client", async original => ({ ...await original<typeof import("@/domain/media/media-client")>(), uploadMedia: vi.fn() }));
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const file = (name = "first.png") => new File(["synthetic"], name, { type: "image/png" });
function ready(owner = "A"): Extract<ChatWorkspaceControllerState, { status: "ready" }> {
  const conversations = ["A", "B"].map(id => ({ id, title: id, modelKey: "fixture", createdAt: 1, updatedAt: 1, messageCount: 0 }));
  return { status: "ready", pendingConversationId: null, switchError: null, workspace: {
    conversations, selectedConversationId: owner, selectedConversation: conversations.find(item => item.id === owner)!,
    history: { conversationId: owner, messages: [], pageSize: 50, oldestCursor: null, olderPageStatus: "exhausted" },
    setup: { conversationId: owner, conversationTitle: owner, modelKey: "fixture", modelLabel: "fixture", modelKnown: true,
      models: [], status: "ready", setupActionRequired: false,
      readiness: { kind: "available", value: { ready: true, reason: "ready", modelKey: "fixture", setupActionRequired: false } } },
  } };
}
function pending(): Extract<ChatSendState, { kind: "sending-user" }> {
  return { kind: "sending-user", executionId: "execution:1", conversationId: "A", optimisticUser: {
    overlayId: "optimistic:1", clientMessageId: "client:1", content: "原提交", createdAt: 1, attachments: ["/uploads/1700000000001.png"],
  } };
}
function setup(onSend: NonNullable<React.ComponentProps<typeof ChatWorkspaceView>["onSend"]>, onCancelExecution = vi.fn()) {
  let n = 0, state = ready(), sendState: ChatSendState = { kind: "idle" };
  vi.mocked(uploadMedia).mockReset().mockImplementation(async uploaded => ({ url: `/uploads/${1700000000000 + ++n}.png`, name: uploaded.name, type: "image/png" }));
  vi.spyOn(URL, "createObjectURL").mockImplementation(blob => `blob:${(blob as File).name}`);
  const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  const hooks = hookSession(() => ChatWorkspaceView({ state, sendState, getSendState: () => sendState, onSend, onCancelExecution, onRetry: vi.fn(), onSelectConversation: vi.fn(), onRetryConversationSwitch: vi.fn() }));
  const shell = () => find(hooks.render(), ChatShell).props;
  const sender = () => find(shell().composer, Sender).props;
  const media = () => find(sender().attachments, AttachmentDrafts).props;
  const recovery = () => find(sender().feedback, SubmissionRecovery).props;
  hooks.render(); hooks.commit();
  return { ...hooks, shell, sender, media, recovery, revoke,
    select: (owner: string) => { state = ready(owner); hooks.render(); hooks.commit(); },
    setState: (next: typeof state) => { state = next; hooks.render(); hooks.commit(); },
    execute: (next: ChatSendState) => { sendState = next; hooks.render(); hooks.commit(); },
  };
}

describe("Main Chat submission snapshots and next drafts", () => {
  it("sends from the card without detaching a Composer draft or its attachment", async () => {
    const send = vi.fn(async () => true);
    const s = setup(send);
    const state = ready();
    const question = mapMessage({ ...questionMessageWire(), conv_id: "A" });
    s.setState({ ...state, workspace: { ...state.workspace, history: { ...state.workspace.history!, messages: [question] } } });
    s.sender().onDraftChange!({ value: "稍后发送的草稿", recoveryDrafts: [] });
    s.sender().onFiles!([file()]);
    await Promise.resolve();
    const reply = { questionId, action: "selected", optionIds } as const;
    const card = find(s.shell().children, BubbleList).props;
    expect(card.questionDisabled).toBe(false);
    expect(await card.onQuestionReply!(question.id, reply)).toBe(true);
    expect(send).toHaveBeenCalledExactlyOnceWith("", [], "A", { messageId: question.id, reply });
    expect(s.media().items.map(item => item.file.name)).toEqual(["first.png"]);
    expect(s.recovery().items).toEqual([]);
    s.select("B");
    expect(await card.onQuestionReply!(question.id, reply)).toBe(false);
    expect(send).toHaveBeenCalledOnce();
    s.select("A");
    expect(s.sender().initialDraft?.value).toBe("稍后发送的草稿");
    s.dispose();
  });

  it("keeps text and attachment editing through generation/Stop, including upload; terminal settles only the original submission", async () => {
    const cancel = vi.fn(), s = setup(async () => true, cancel);
    const fact = await executionReader({ phase: "generating", terminal: false, outcome: null, ownerAvailable: true, cancelable: true })("A", encodeChatExecutionId("send", "client:1"));
    s.execute({ ...pending(), serverExecution: fact });
    expect(s.sender().action).toBe("stop"); expect(s.sender().disabled).toBe(false);
    s.sender().onDraftChange!({ value: "下一条中文草稿", recoveryDrafts: [] });
    vi.mocked(uploadMedia).mockImplementationOnce(() => new Promise(() => {}));
    s.sender().onFiles!([file("uploading.png")]);
    expect(s.sender().attachmentsReady).toBe(false); expect(s.media().disabled).toBe(false);
    await s.sender().onStop!(); expect(cancel).toHaveBeenCalledOnce();
    const id = s.media().items[0].id; s.media().store.remove("A", id);
    s.execute({ ...pending(), serverExecution: { ...fact, cancelRequested: true, cancelable: false } });
    expect(s.sender().action).toBe("stopping");
    s.sender().onFiles!([file("next.png")]); await Promise.resolve();
    s.execute({ kind: "idle", confirmedSend: { conversationId: "A", clientMessageId: "client:1" }, serverExecution: { ...fact, terminal: true, outcome: "cancelled", phase: "terminal" } });
    expect(s.sender().action).toBe("send"); expect(s.media().items.map(item => item.file.name)).toEqual(["next.png"]);
    s.select("B"); s.select("A"); expect(s.sender().initialDraft?.value).toBe("下一条中文草稿"); s.dispose();
  });
  it.each(["success", "failure", "late"])("clears only the accepted %s submission recovery and keeps unrelated recoveries and next attachments", async outcome => {
    let finish!: (value: boolean) => void;
    const s = setup(() => new Promise<boolean>(resolve => { finish = resolve; }));
    const unrelated = s.media().store.capture("A")!;
    unrelated.preserve("other execution", "other-client"); unrelated.release();
    const sending = s.sender().onSend!("原提交");
    s.execute(pending()); finish(false); await sending;
    expect(s.recovery().items.map(item => item.clientMessageId)).toEqual(["other-client"]);
    expect(s.media().store.getRecoveries("A").map(item => item.clientMessageId)).toEqual(["other-client", "client:1"]);
    s.sender().onFiles!([file("next.png")]); await Promise.resolve();
    s.execute(outcome === "late" ? { ...pending(), optimisticUser: { ...pending().optimisticUser, clientMessageId: "next-client", content: "下一次提交" }, reconciledSend: { conversationId: "A", clientMessageId: "client:1" } } : outcome === "success" ? { kind: "idle", confirmedSend: { conversationId: "A", clientMessageId: "client:1" } } : { kind: "error", conversationId: "A", acceptedSend: { conversationId: "A", clientMessageId: "client:1" }, confirmedFailure: true, failedMessageId: "failed", error: { code: "provider-failure", message: "failed", field: null, providerFailure: null } });
    expect(s.recovery().items.map(item => item.clientMessageId)).toEqual(["other-client"]);
    expect(s.media().items.map(item => item.file.name)).toEqual(["next.png"]);
    s.dispose();
  });

  it("does not discard a new rejected submission because an older send was confirmed", async () => {
    const s = setup(async () => false);
    s.execute({ kind: "idle", confirmedSend: { conversationId: "A", clientMessageId: "previous-client" } });
    await s.sender().onSend!("new unsent input"); s.render(); s.commit();
    expect(s.recovery().items).toMatchObject([{ content: "new unsent input" }]);
    s.dispose();
  });
  it("detaches submitted attachments immediately, keeps optimistic URLs and new attachments, and releases only its own leases", async () => {
    let finish!: (value: boolean) => void;
    const send = vi.fn(() => new Promise<boolean>(resolve => { finish = resolve; })), s = setup(send);
    s.sender().onFiles!([file()]); await Promise.resolve();
    const old = s.media().items[0], viewer = s.media().store.retain([old.id]);
    const accepted = s.sender().onSend!("原提交");
    expect(s.media().items).toEqual([]); expect(s.revoke).not.toHaveBeenCalled();
    s.execute(pending());
    expect(s.sender().disabled).toBe(false); expect(s.sender().submitDisabled).toBe(true);
    expect(find(s.shell().composer, AttachmentDrop).props.disabled).toBe(false);
    expect(find(s.sender().tools, AttachmentPicker).props.disabled).toBe(false);
    expect(find(s.shell().children, BubbleList).props.messages[0]).toMatchObject({ kind: "user", attachments: [{ kind: "image", url: old.uploaded!.url }] });
    s.sender().onFiles!([file("next.png")]); await Promise.resolve(); finish(true); expect(await accepted).toBe(true);
    expect(s.media().items.map(item => item.file.name)).toEqual(["next.png"]);
    expect(send).toHaveBeenCalledWith("原提交", [old.uploaded!.url], "A");
    expect(s.revoke).not.toHaveBeenCalled(); viewer(); expect(s.revoke).toHaveBeenCalledWith("blob:first.png"); s.dispose();
  });
  it.each([false, "throw"])("freezes a failed/unknown snapshot (%s), blocks recovery while active, and restores explicitly without overwriting new drafts", async outcome => {
    let finish!: () => void;
    const s = setup(() => new Promise<boolean>((resolve, reject) => { finish = () => outcome === "throw" ? reject(new Error("synthetic")) : resolve(false); }));
    s.sender().onFiles!([file()]); await Promise.resolve(); const result = s.sender().onSend!("原提交");
    s.sender().onFiles!([file("next.png")]); await Promise.resolve(); finish(); expect(await result).toBe("retained");
    expect(s.media().items.map(item => item.file.name)).toEqual(["next.png"]);
    const snapshot = s.recovery().items[0], append = vi.fn(() => true); s.sender().apiRef!.current = { append };
    const active = pending(); s.execute({ ...active, kind: "finalization-uncertain", assistant: { overlayId: "ai", assistantMessageId: null, content: "", thinking: null, simpleThink: null, usage: null, createdAt: 1 }, executionError: null, error: { code: "network", message: "unknown", field: null, providerFailure: null } });
    expect(s.recovery().locked).toBe(true); s.recovery().onRestore(snapshot); expect(append).not.toHaveBeenCalled();
    s.execute({ kind: "idle" }); const restore = s.recovery().onRestore; restore(snapshot); restore(snapshot);
    expect(append).toHaveBeenCalledExactlyOnceWith("原提交"); expect(s.recovery().items).toEqual([]);
    expect(s.media().items.map(item => item.file.name)).toEqual(["first.png", "next.png"]);
    expect(vi.mocked(uploadMedia)).toHaveBeenCalledTimes(2); s.dispose();
  });
  it("isolates A/B text and attachments and does not redirect a late rejected submission into B", async () => {
    let finish!: (value: boolean) => void;
    const s = setup(() => new Promise(resolve => { finish = resolve; }));
    s.sender().onDraftChange!({ value: "A 下一轮", recoveryDrafts: [] });
    s.sender().onFiles!([file()]); await Promise.resolve(); const original = s.sender().onSend!("A 原提交");
    s.select("B"); expect(s.sender().initialDraft).toBeUndefined();
    s.sender().onDraftChange!({ value: "B 草稿", recoveryDrafts: [] }); s.sender().onFiles!([file("b.png")]); await Promise.resolve();
    finish(false); await original;
    expect(s.media().items.map(item => item.file.name)).toEqual(["b.png"]); expect(s.recovery().items).toEqual([]);
    s.select("A"); expect(s.sender().initialDraft?.value).toBe("A 下一轮"); expect(s.recovery().items[0].content).toBe("A 原提交");
    s.select("B"); expect(s.sender().initialDraft?.value).toBe("B 草稿"); s.dispose();
  });
  it("does not resurrect an owner removed before a delayed rejection", async () => {
    let finish!: (value: boolean) => void;
    const s = setup(() => new Promise(resolve => { finish = resolve; }));
    s.sender().onFiles!([file()]); await Promise.resolve(); const result = s.sender().onSend!("");
    const store = s.media().store, state = ready("B"); s.setState({ ...state, workspace: { ...state.workspace, conversations: state.workspace.conversations.filter(item => item.id !== "A") } });
    finish(false); await result; expect(store.get("A")).toEqual([]); expect(store.getRecoveries("A")).toEqual([]);
    expect(s.revoke).toHaveBeenCalledExactlyOnceWith("blob:first.png"); s.dispose();
  });
});
