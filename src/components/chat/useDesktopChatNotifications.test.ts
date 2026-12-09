import { describe, expect, it, vi } from "vitest";
import { openNotificationMessage } from "./useDesktopChatNotifications";

const message = { conversationId: "target", messageId: "message" };

describe("desktop notification navigation", () => {
  it("switches to the exact conversation before loading the history anchor", async () => {
    const calls: string[] = [];
    await openNotificationMessage(message,
      async id => { calls.push(id); },
      async (owner, anchor) => { calls.push(`${owner}/${anchor}`); },
      () => true);
    expect(calls).toEqual(["target", "target/message"]);
  });

  it("drops a superseded click after the conversation switch", async () => {
    const navigate = vi.fn();
    expect(await openNotificationMessage(message, vi.fn(), navigate, () => false)).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });

  it("preserves an unavailable target as a recoverable navigation failure", async () => {
    const navigate = vi.fn().mockRejectedValueOnce(new Error("message was deleted"));
    await expect(openNotificationMessage(message, vi.fn(), navigate, () => true)).rejects.toThrow();
    expect(navigate).toHaveBeenCalledExactlyOnceWith("target", "message");
  });
});
