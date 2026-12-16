import {
  RealtimeContractError,
  type RealtimeEvent,
} from "@/application/realtime/realtime-types";
import { parseActivityEvent, parseActivityEnabled } from "@/domain/activity/activity-mappers";

export function mapRealtimeEvent(input: unknown): RealtimeEvent {
  try {
    if (!isPlainRecord(input)) {
      throw contractError();
    }

    const rawType = ownValue(input, "type");
    if (typeof rawType !== "string" || rawType.trim().length === 0) {
      throw contractError();
    }

    switch (rawType) {
      case "diary_msg_created": {
        const data = eventData(input);
        return { type: "diary-message-created", entryId: nonEmptyId(data, "entry_id"), messageId: nonEmptyId(data, "id") };
      }
      case "diary_entry_created":
      case "diary_entry_deleted":
        return { type: rawType === "diary_entry_created" ? "diary-entry-created" : "diary-entry-deleted", entryId: eventId(input, "id") };
      case "reaction":
      case "heart_whisper":
      case "web_search_result": {
        const data = eventData(input);
        const messageId = data[rawType === "reaction" ? "target_message_id" : rawType === "heart_whisper" ? "msg_id" : "source_message_id"];
        if (typeof messageId !== "string" || !messageId.trim()) return { type: "unknown", rawType };
        return { type: "capability-invalidated", messageId, conversationId: typeof data.conv_id === "string" && data.conv_id ? data.conv_id : null };
      }
      case "schedule_changed":
        return { type: "schedule-changed" };
      case "schedule_alarm": {
        const data = input.data;
        // A malformed legacy task must not break the shared message stream.
        if (!isPlainRecord(data) || typeof data.id !== "string" || !data.id.trim() || typeof data.content !== "string" || typeof data.trigger_at !== "string") return { type: "unknown", rawType };
        return { type: "schedule-alarm", id: data.id, content: data.content, triggerAt: data.trigger_at };
      }
      case "monitor_alert": {
        const data = input.data;
        return isPlainRecord(data) && typeof data.content === "string" ? { type: "monitor-alert", content: data.content } : { type: "unknown", rawType };
      }
      case "location_update": {
        const data = eventData(input); // Only freshness metadata crosses this boundary, never a partial status DTO.
        const stamp = data.updated_at;
        if (stamp !== undefined && (typeof stamp !== "number" || !Number.isFinite(stamp) || stamp < 0)) throw contractError();
        return { type: "location-updated", reportedAt: typeof stamp === "number" && stamp > 0 ? stamp : null };
      }
      case "activity_log": {
        const event = parseActivityEvent(eventData(input));
        return { type: "activity-log", timestamp: event.timestamp, device: event.device };
      }
      case "activity_config_changed":
        return { type: "activity-config-changed", enabled: parseActivityEnabled(eventData(input)) };
      case "msg_generation_error_changed":
        return mapMessageEvent(input, "generation-error-invalidated");
      case "msg_created":
        return mapMessageEvent(input, "message-created");
      case "msg_updated":
        return mapMessageEvent(input, "message-updated");
      case "msg_deleted":
        return mapMessageEvent(input, "message-deleted");
      case "conv_created":
        return mapConversationEvent(input, "conversation-created");
      case "conv_updated":
        return mapConversationEvent(input, "conversation-updated");
      case "conv_deleted":
        return mapConversationEvent(input, "conversation-deleted");
      case "file_synced":
        return {
          type: "file-synced",
          conversationId: eventId(input, "conv_id"),
        };
      default:
        return { type: "unknown", rawType };
    }
  } catch (error) {
    if (error instanceof RealtimeContractError) {
      throw error;
    }
    throw contractError();
  }
}

function mapMessageEvent(
  input: Record<string, unknown>,
  type: "message-created" | "message-updated" | "message-deleted" | "generation-error-invalidated",
): RealtimeEvent {
  const data = eventData(input);
  return {
    type,
    messageId: nonEmptyId(data, "id"),
    conversationId: nonEmptyId(data, "conv_id"),
  };
}

function mapConversationEvent(
  input: Record<string, unknown>,
  type:
    | "conversation-created"
    | "conversation-updated"
    | "conversation-deleted",
): RealtimeEvent {
  return {
    type,
    conversationId: eventId(input, "id"),
  };
}

function eventId(
  input: Record<string, unknown>,
  key: "id" | "conv_id",
): string {
  return nonEmptyId(eventData(input), key);
}

function eventData(
  input: Record<string, unknown>,
): Record<string, unknown> {
  const data = ownValue(input, "data");
  if (!isPlainRecord(data)) {
    throw contractError();
  }
  return data;
}

function nonEmptyId(
  input: Record<string, unknown>,
  key: string,
): string {
  const value = ownValue(input, key);
  if (typeof value !== "string" || value.trim().length === 0) {
    throw contractError();
  }
  return value;
}

function ownValue(
  input: Record<string, unknown>,
  key: string,
): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(input, key);
  if (!descriptor || !("value" in descriptor)) {
    throw contractError();
  }
  return descriptor.value;
}

function isPlainRecord(
  input: unknown,
): input is Record<string, unknown> {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    return false;
  }
  const prototype = Object.getPrototypeOf(input);
  return prototype === Object.prototype || prototype === null;
}

function contractError(): RealtimeContractError {
  return new RealtimeContractError(
    "Realtime event violates its contract",
  );
}
