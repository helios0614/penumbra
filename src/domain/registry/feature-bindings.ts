export const FEATURE_GROUPS = [
  { name: "主对话", usages: ["main_chat"] },
  { name: "记忆与联网", usages: ["memory_sentinel", "memory_digest", "web_compression"] },
  { name: "速记与感知", usages: ["quick_note_compression", "camera_sentinel", "location_sentinel"] },
  { name: "独立任务", usages: ["book_annotation", "game_decision", "diary_chat"] },
] as const;
export type FeatureUsage = typeof FEATURE_GROUPS[number]["usages"][number];
export const FEATURE_NAMES: Record<FeatureUsage, string> = {
  main_chat: "新对话默认模型", memory_sentinel: "记忆哨兵", memory_digest: "记忆总结（Memory Digest）",
  web_compression: "网页内容压缩", quick_note_compression: "速记压缩", camera_sentinel: "摄像头哨兵",
  location_sentinel: "位置哨兵", book_annotation: "书籍批注", game_decision: "游戏决策", diary_chat: "日记生成（Diary Chat）",
};
export interface FeatureSelection { readonly connection_id: string; readonly protocol: string; readonly model: string }
export interface FeatureBinding {
  readonly usage: FeatureUsage;
  readonly selection: FeatureSelection | null;
  readonly diagnostic: string | null;
  readonly allowed_protocols: readonly string[];
  readonly lifecycle: string;
  readonly follow_main?: boolean;
}
const protocolNames: Readonly<Record<string, string>> = {
  openai_chat_completions: "OpenAI", anthropic_messages: "Anthropic",
};
const statusNames: Readonly<Record<string, string>> = {
  feature_binding_required: "未配置", main_default_not_selected: "未配置", main_selection_required: "未配置",
  disabled_profile: "连接已停用", missing_credential: "缺少凭据", missing_profile: "连接不存在",
  unknown_profile: "连接不存在", incompatible_protocol: "协议不兼容", unsupported_protocol: "协议不受支持",
  invalid_feature_binding: "绑定无法解析",
};
export const protocolName = (protocol: string): string => Object.prototype.hasOwnProperty.call(protocolNames, protocol) ? protocolNames[protocol] : protocol;
export function featureStatus(feature: FeatureBinding): string {
  if (feature.diagnostic) return Object.prototype.hasOwnProperty.call(statusNames, feature.diagnostic) ? statusNames[feature.diagnostic] : "配置异常";
  return feature.selection ? "已配置 · 当前可用" : "未配置 · 请检查";
}
export function featureScope(feature: FeatureBinding): string {
  if (feature.lifecycle === "new_session_default") {
    if (feature.usage === "main_chat") return "影响之后新建的主对话，不修改已有会话。";
    if (feature.usage === "game_decision") return "影响之后新建的游戏会话，不修改已有游戏会话。";
    if (feature.usage === "diary_chat") return "影响之后启动的日记投喂，已有草稿沿用原模型选择。";
  }
  if (feature.lifecycle === "request_default" && feature.usage === "book_annotation") return "影响后续使用默认分配的单次或批量批注任务；单次任务可另行指定。";
  if (feature.lifecycle === "feature") return feature.usage === "quick_note_compression"
    ? "影响之后使用此分配的速记 Step 1 请求。" : "影响之后使用此模型分配的任务。";
  return "生效范围需结合当前配置确认。";
}
export const sameSelection = (a: FeatureSelection | null, b: FeatureSelection | null) => a === b || !!a && !!b &&
  a.connection_id === b.connection_id && a.protocol === b.protocol && a.model === b.model;
