import { apiRequest } from "@/lib/api";
import { readPublicMessage } from "./message-client";
import type { Message } from "./message-types";

export class MessageEditError extends Error {}

/** The legacy PUT acknowledges even missing IDs. Only an HTTP reread confirms a save. */
export async function editMessageContent(original: Message, content: string): Promise<Message> {
  if (!original.id || !original.conversationId || !["user", "assistant"].includes(original.rawRole)) {
    throw new MessageEditError("这条消息暂时不可编辑。");
  }
  const checkIdentity = (message: Message) => {
    if (message.id !== original.id || message.conversationId !== original.conversationId || message.rawRole !== original.rawRole) {
      throw new MessageEditError("消息已发生变化，请关闭编辑并刷新后确认。");
    }
  };
  const current = await readPublicMessage(original.id);
  checkIdentity(current);
  // Also handles a previous PUT succeeding while its response/readback was lost.
  if (current.content === content) return current;
  if (current.content !== original.content) {
    throw new MessageEditError("消息内容已变化，编辑内容已保留，请关闭并刷新后确认。");
  }
  const result = await apiRequest<unknown>(`/api/messages/${encodeURIComponent(original.id)}`, {
    method: "PUT", body: { content }, headers: { "X-Aion-Generation-Error-Version": "1" },
  });
  if (!result || typeof result !== "object" || !("ok" in result) || result.ok !== true) {
    throw new MessageEditError("保存暂未确认，编辑内容已保留，请重试或刷新检查。");
  }
  const saved = await readPublicMessage(original.id);
  checkIdentity(saved);
  if (saved.content !== content) {
    throw new MessageEditError("最新内容与编辑结果不一致，编辑内容已保留，请刷新确认。");
  }
  return saved;
}
