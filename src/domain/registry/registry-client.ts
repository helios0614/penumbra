import { apiRequest, ApiError, openApiStream, StreamContractError, type ApiRequestOptions } from "@/lib/api";
import { parseSseJsonData, parseSseStream, SseDataError, SseFramingError } from "@/lib/sse";
import { PROBE_PROTOCOLS, TRANSPORTS, RegistryError, validLiteral, validBaseUrl,
  type Connection, type ConnectionList, type ConnectionWrite, type ConnectionFields, type ConnectionReferences,
  type DiscoveredModels, type ProbeProtocol, type ProbeResult } from "./registry-types";
import { FEATURE_GROUPS, type FeatureBinding, type FeatureSelection, type FeatureUsage } from "./feature-bindings";

const base = "/api/registry/connections";
const path = (id: string) => `${base}/${encodeURIComponent(id)}`;
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === "string";
function invalid(): never { throw new RegistryError("contract"); }
function diagnostic(value: unknown): string { return text(value) && /^[a-z][a-z0-9_]{0,95}$/.test(value) ? value : "unknown"; }
const validTokenCount = (value: unknown) => value == null || (typeof value === "number" && Number.isSafeInteger(value) && value >= 0);

function requestError(error: unknown, probe: boolean): RegistryError {
  if (!(error instanceof ApiError)) return new RegistryError("unknown");
  const data = record(error.data) && record(error.data.detail) ? error.data.detail : null;
  const providerCode = probe && diagnostic(data?.code).startsWith("provider_") ? diagnostic(data?.code) : null;
  const code = providerCode ?? (error.status === 401 || error.status === 403 ? "unauthorized" :
    error.code === "TIMEOUT" ? "timeout" : error.code === "NETWORK_ERROR" ? "network" : diagnostic(data?.code));
  const safeMessage = probe && text(data?.safe_message) ? data.safe_message.slice(0, 601) : undefined;
  return new RegistryError(code, error.status, safeMessage);
}

async function request(url: string, method: string, body?: Record<string, unknown>, options?: ApiRequestOptions): Promise<unknown> {
  try { return await apiRequest<unknown>(url, { ...options, method, body, cache: "no-store" }); }
  catch (error) { throw requestError(error, url.endsWith("/test")); }
}
export function parseConnection(value: unknown, expectedId?: string): Connection {
  if (!record(value) || !text(value.id) || !value.id || (expectedId !== undefined && value.id !== expectedId) ||
    !text(value.name) || !text(value.base_url) || typeof value.enabled !== "boolean" ||
    !TRANSPORTS.includes(value.transport as never) || !(value.default_model == null || text(value.default_model)) ||
    !(value.gateway_id == null || text(value.gateway_id)) || !record(value.credential)) return invalid();
  const credential = value.credential;
  if (typeof credential.configured !== "boolean" || !text(credential.masked) || !(credential.secret_ref === null || text(credential.secret_ref)) ||
    (credential.configured && !credential.secret_ref)) return invalid();
  return { id: value.id, name: value.name, base_url: value.base_url, enabled: value.enabled,
    default_model: value.default_model ?? null, gateway_id: value.gateway_id ?? null, transport: value.transport as Connection["transport"],
    credential: { configured: credential.configured, masked: credential.masked, secret_ref: credential.secret_ref as string | null } };
}
export async function listConnections(options?: ApiRequestOptions): Promise<ConnectionList> {
  const raw = await request(base, "GET", undefined, options);
  if (!record(raw) || raw.schema_version !== 2 || !["projected_v2", "persisted_v2"].includes(String(raw.authority_state)) ||
    typeof raw.migration_required !== "boolean" || !Array.isArray(raw.connections) || !Array.isArray(raw.diagnostics) || !Array.isArray(raw.deferred_usages)) return invalid();
  const connections = raw.connections.map(item => parseConnection(item));
  if (new Set(connections.map(item => item.id)).size !== connections.length) return invalid();
  return { schema_version: 2, authority_state: raw.authority_state as ConnectionList["authority_state"], migration_required: raw.migration_required,
    connections, diagnosticCount: raw.diagnostics.length, deferredCount: raw.deferred_usages.length };
}
export async function getConnection(id: string, options?: ApiRequestOptions): Promise<Connection> {
  return parseConnection(await request(path(id), "GET", undefined, options), id);
}
export async function getConnectionReferences(id: string, options?: ApiRequestOptions): Promise<ConnectionReferences> {
  const raw = await request(`${path(id)}/references`, "GET", undefined, options);
  if (!record(raw) || !Array.isArray(raw.references) || !Array.isArray(raw.unresolved)) return invalid();
  const parse = (item: unknown) => {
    if (!record(item) || !text(item.scope) || !text(item.id)) return invalid();
    return { scope: item.scope, id: item.id };
  };
  return { references: raw.references.map(parse), unresolved: raw.unresolved.map(item => ({ ...parse(item), code: record(item) ? diagnostic(item.code) : "unknown" })) };
}
export function connectionWrite(input: ConnectionWrite, create = false): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  for (const field of ["name", "base_url", "enabled", "default_model", "transport", "gateway_id"] as const) {
    if (Object.prototype.hasOwnProperty.call(input, field)) body[field] = input[field];
  }
  if ((create || input.name !== undefined) && (typeof input.name !== "string" || !input.name.trim())) throw new RegistryError("validation");
  if ((create || input.base_url !== undefined) && (typeof input.base_url !== "string" || !validBaseUrl(input.base_url))) throw new RegistryError("validation");
  if (input.default_model !== undefined && input.default_model !== null && !validLiteral(input.default_model)) throw new RegistryError("validation");
  if (input.transport !== undefined && !TRANSPORTS.includes(input.transport)) throw new RegistryError("validation");
  if (input.credential != null) {
    if (!input.credential.trim() || /[•●*]{3,}/.test(input.credential)) throw new RegistryError("explicit_clear_required");
    body.credential = input.credential;
    if (input.secret_ref) body.secret_ref = input.secret_ref;
  }
  return body;
}
export async function createConnection(input: ConnectionFields & { credential?: string }, options?: ApiRequestOptions) {
  return parseConnection(await request(base, "POST", connectionWrite(input, true), options));
}
export async function updateConnection(id: string, input: ConnectionWrite, options?: ApiRequestOptions) {
  return parseConnection(await request(path(id), "PATCH", connectionWrite(input), options), id);
}
export async function deleteConnection(id: string, options?: ApiRequestOptions) {
  const raw = await request(path(id), "DELETE", undefined, options);
  if (!record(raw) || raw.ok !== true) return invalid();
  return true;
}
export async function revealCredential(id: string, secretRef: string, options?: ApiRequestOptions): Promise<string> {
  const raw = await request(`${path(id)}/credential/reveal`, "POST", { secret_ref: secretRef }, options);
  if (!record(raw) || !text(raw.secret)) return invalid();
  return raw.secret;
}
export async function clearCredential(id: string, secretRef: string, options?: ApiRequestOptions): Promise<Connection> {
  return parseConnection(await request(`${path(id)}/credential/clear`, "POST", { secret_ref: secretRef }, options), id);
}
export async function testConnection(id: string, protocol: ProbeProtocol, model: string, options?: ApiRequestOptions, prompt?: string): Promise<ProbeResult> {
  if (!PROBE_PROTOCOLS.includes(protocol) || !validLiteral(model)) throw new RegistryError("validation");
  if (prompt !== undefined && (!prompt.trim() || [...prompt].length > 10000)) throw new RegistryError("invalid_test_prompt");
  const raw = await request(`${path(id)}/test`, "POST", { connection_id: id, protocol, model: model.trim(), ...(prompt === undefined ? {} : { prompt }) }, { timeoutMs: 35_000, ...options });
  if (!record(raw) || raw.connection_id !== id || raw.protocol !== protocol || raw.model !== model.trim() || raw.ok !== true ||
    raw.test_type !== "basic_nonstream" || raw.validates_full_chat !== false) return invalid();
  if (prompt !== undefined && (!text(raw.content) || !validTokenCount(raw.input_tokens) || !validTokenCount(raw.output_tokens))) return invalid();
  return { ok: true, connection_id: id, protocol, model: raw.model as string, test_type: "basic_nonstream", validates_full_chat: false,
    ...(prompt === undefined ? {} : { content: raw.content as string, input_tokens: raw.input_tokens as number | null ?? null, output_tokens: raw.output_tokens as number | null ?? null }) };
}

export async function streamConnectionTest(
  id: string,
  protocol: ProbeProtocol,
  model: string,
  { signal, onDelta }: { signal?: AbortSignal; onDelta: (text: string) => void },
  prompt: string,
): Promise<ProbeResult> {
  if (!PROBE_PROTOCOLS.includes(protocol) || !validLiteral(model)) throw new RegistryError("validation");
  if (!prompt.trim() || [...prompt].length > 10000) throw new RegistryError("invalid_test_prompt");
  const selection = { connection_id: id, protocol, model: model.trim() };
  let content = "";
  try {
    const response = await openApiStream(`${path(id)}/test/stream`, {
      method: "POST", body: { ...selection, prompt }, signal,
      cache: "no-store", timeoutMs: 35_000, streamIdleTimeoutMs: 35_000,
    });
    if (!/^text\/event-stream(?:;|$)/i.test(response.contentType)) {
      await response.body.cancel();
      return invalid();
    }
    for await (const frame of parseSseStream(response.body, { signal })) {
      const data = parseSseJsonData(frame);
      if (!record(data)) return invalid();
      if (frame.event === "delta" && text(data.text)) {
        content += data.text;
        onDelta(data.text);
        continue;
      }
      if (frame.event === "error" && typeof data.status === "number" &&
        Number.isInteger(data.status) && data.status >= 400 && data.status <= 599) {
        throw new RegistryError(diagnostic(data.code), data.status, text(data.safe_message) ? data.safe_message.slice(0, 601) : undefined);
      }
      if (frame.event === "done" && data.connection_id === id && data.protocol === protocol && data.model === selection.model &&
        validTokenCount(data.input_tokens) && validTokenCount(data.output_tokens)) {
        return { ok: true, ...selection, test_type: "basic_stream", validates_full_chat: false, content,
          input_tokens: (data.input_tokens as number | null | undefined) ?? null,
          output_tokens: (data.output_tokens as number | null | undefined) ?? null };
      }
      return invalid();
    }
  } catch (error) {
    if (error instanceof RegistryError) throw error;
    if (error instanceof SseDataError || error instanceof SseFramingError || error instanceof StreamContractError) return invalid();
    if (error instanceof ApiError && error.status === 404 && (!record(error.data) || !record(error.data.detail))) {
      throw new RegistryError("stream_probe_unavailable", 404);
    }
    throw requestError(error, true);
  }
  return invalid();
}

export async function discoverModels(id: string, protocol: ProbeProtocol, afterId?: string, options?: ApiRequestOptions): Promise<DiscoveredModels> {
  if (afterId !== undefined && protocol !== "anthropic_messages") throw new RegistryError("unsupported_pagination");
  const raw = await request(`${path(id)}/fetch-models`, "POST", undefined,
    { timeoutMs: 35_000, ...options, query: { protocol, after_id: afterId } });
  if (!record(raw) || raw.connection_id !== id || raw.protocol !== protocol || raw.operation !== "model_list" ||
    !Array.isArray(raw.models) || !raw.models.every(text) || typeof raw.truncated !== "boolean" ||
    !(raw.next_page === null || text(raw.next_page))) return invalid();
  return { connection_id: id, protocol, operation: "model_list", models: raw.models as string[], truncated: raw.truncated, next_page: raw.next_page as string | null };
}

const featureBase = "/api/registry/feature-bindings";
function parseSelection(value: unknown): FeatureSelection {
  // Retain recognizable invalid historical literals/protocols for repair, without normalizing.
  if (!record(value) || !text(value.connection_id) || !text(value.protocol) || !text(value.model)) return invalid();
  return { connection_id: value.connection_id, protocol: value.protocol, model: value.model };
}
export async function listFeatureBindings(options?: ApiRequestOptions): Promise<readonly FeatureBinding[]> {
  const raw = await request(featureBase, "GET", undefined, options);
  if (!record(raw) || !Array.isArray(raw.features)) return invalid();
  const features = raw.features;
  const usages = FEATURE_GROUPS.flatMap(group => [...group.usages]);
  return usages.map(usage => {
    const matches = features.filter(item => record(item) && item.usage === usage);
    if (matches.length !== 1) return invalid();
    const item = matches[0];
    if (!record(item) || !(item.diagnostic === null || text(item.diagnostic)) ||
      !Array.isArray(item.allowed_protocols) || !item.allowed_protocols.every(text) ||
      new Set(item.allowed_protocols).size !== item.allowed_protocols.length || !text(item.lifecycle)) return invalid();
    const followMain = usage === "diary_chat" ? item.follow_main : undefined;
    if (followMain !== undefined && typeof followMain !== "boolean") return invalid();
    return { usage, selection: item.selection === null ? null : parseSelection(item.selection), diagnostic: item.diagnostic === null ? null : diagnostic(item.diagnostic),
      allowed_protocols: item.allowed_protocols as string[], lifecycle: item.lifecycle,
      ...(followMain !== undefined ? { follow_main: followMain } : {}) };
  });
}
export async function updateFeatureBinding(usage: FeatureUsage, selection: FeatureSelection, options?: ApiRequestOptions): Promise<FeatureSelection> {
  if (!selection.connection_id || !selection.protocol || !validLiteral(selection.model)) throw new RegistryError("validation");
  const body = { connection_id: selection.connection_id, protocol: selection.protocol, model: selection.model.trim() };
  const raw = await request(`${featureBase}/${encodeURIComponent(usage)}`, "PUT", body, options);
  if (!record(raw) || raw.usage !== usage) return invalid();
  return parseSelection(raw);
}
export async function clearFeatureBinding(usage: FeatureUsage, options?: ApiRequestOptions): Promise<boolean> {
  const raw = await request(`${featureBase}/${encodeURIComponent(usage)}`, "DELETE", undefined, options);
  if (!record(raw) || raw.ok !== true) return invalid();
  return true;
}

export async function updateDiaryChatFollowMain(follow: boolean, options?: ApiRequestOptions): Promise<void> {
  const raw = await request("/api/settings", "PUT", { diary_chat_follow_main: follow }, options);
  if (!record(raw) || raw.ok !== true) return invalid();
}
