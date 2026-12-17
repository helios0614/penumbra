import type { GenerationError, JsonValue } from "@/domain/message/message-types";

export type GenerationErrorDetailItem = {
  readonly label: string;
  readonly values: readonly string[];
  readonly mono?: boolean;
};

export type GenerationErrorPresentation = {
  readonly title: string;
  readonly provider?: string;
  readonly httpStatus?: string;
  readonly errorType?: string;
  readonly exceptionType?: string;
  readonly stage?: string;
  readonly message?: string;
  readonly detailItems: readonly GenerationErrorDetailItem[];
  readonly rawDiagnosticJson?: string;
  readonly hasDetails: boolean;
  readonly copyText: string;
};

const HTTP_HEADER_RE = /^\[(.+?)\s*错误\s+(\d{3})\](?:\s+([a-z0-9_]+))?$/i;
const MARKER_HEADER_RE = /^\[请求出错:\s*([a-z0-9_]+)\]$/i;
const LEGACY_ERROR_PREFIX_RE = /^\[错误\](?:\s+(.*))?$/;
const FORMATTED_PROVIDER_HEADER_RE = /^模型服务请求失败（.+）$/;
const FORMATTED_DEFAULT_HEADER_RE = /^当前回复生成失败。?$/;
const MEANINGLESS_VALUE_RE = /^(?:<nil>|nil|null|none|undefined|-|—)$/i;
const INLINE_ID_RE =
  /\s*[(\[（]\s*(?:(request[\s_-]?id|请求\s*ID)|(diagnostic[\s_-]?id|trace[\s_-]?id|诊断\s*ID))\s*[:：=]\s*([^\s)\]）]+)\s*[)\]）]/gi;

type JsonRecord = Readonly<Record<string, JsonValue>>;

function asRecord(value: JsonValue | undefined): JsonRecord | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as JsonRecord)
    : undefined;
}

function nonEmptyString(value: JsonValue | undefined): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function meaningfulValue(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const trimmed = value.trim();
  return trimmed && !MEANINGLESS_VALUE_RE.test(trimmed) ? trimmed : undefined;
}

function statusFromJson(value: JsonValue | undefined): string | undefined {
  if (typeof value === "number" && Number.isInteger(value) && value >= 100 && value <= 599) {
    return String(value);
  }
  if (typeof value === "string" && /^\d{3}$/.test(value.trim())) {
    return value.trim();
  }
  return undefined;
}

function pushUnique(target: string[], raw: string | undefined) {
  const value = meaningfulValue(raw);
  if (value && !target.includes(value)) target.push(value);
}

function collectIdField(target: string[], record: JsonRecord | undefined, keys: readonly string[]) {
  if (!record) return;
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string") {
      pushUnique(target, value);
    } else if (Array.isArray(value)) {
      for (const item of value) {
        if (typeof item === "string") pushUnique(target, item);
      }
    }
  }
}

function extractInlineIds(raw: string): {
  cleaned: string;
  requestIds: string[];
  diagnosticIds: string[];
} {
  const requestIds: string[] = [];
  const diagnosticIds: string[] = [];
  const stripped = raw.replace(
    INLINE_ID_RE,
    (_match, reqLabel: string | undefined, diagLabel: string | undefined, idValue: string) => {
      if (reqLabel) pushUnique(requestIds, idValue);
      else if (diagLabel) pushUnique(diagnosticIds, idValue);
      return "";
    },
  );
  const cleaned = stripped
    .split("\n")
    .map((line) => line.replace(/[ \t]+$/g, "").replace(/[ \t]{2,}/g, " "))
    .join("\n")
    .trim();
  if (!cleaned) {
    return { cleaned: raw.trim(), requestIds: [], diagnosticIds: [] };
  }
  return { cleaned, requestIds, diagnosticIds };
}

export function presentGenerationError(
  error?: GenerationError,
  fallback?: string,
): GenerationErrorPresentation {
  const sourceText = error ? error.text : (fallback ?? "");
  const diagnostic = error?.diagnostic && Object.keys(error.diagnostic).length > 0
    ? error.diagnostic
    : undefined;
  const rawDiagnosticJson = diagnostic ? JSON.stringify(diagnostic, null, 2) : undefined;
  const copyText = error
    ? [error.text, rawDiagnosticJson].filter(Boolean).join("\n")
    : sourceText;

  const rawLines = sourceText.replace(/\r\n/g, "\n").split("\n");
  const firstLine = (rawLines[0] ?? "").trim();

  let title = "当前回复生成失败";
  let provider: string | undefined;
  let httpStatus: string | undefined;
  let errorType: string | undefined;
  let exceptionType: string | undefined;
  let stage: string | undefined;
  const extraDetailEntries: Array<{ label: string; value: string }> = [];
  const requestIds: string[] = [];
  const diagnosticIds: string[] = [];
  const messageLines: string[] = [];
  const unparsedLines: string[] = [];

  let bodyStart = 1;
  const httpMatch = firstLine.match(HTTP_HEADER_RE);
  const markerMatch = firstLine.match(MARKER_HEADER_RE);
  const legacyMatch = firstLine.match(LEGACY_ERROR_PREFIX_RE);

  if (httpMatch) {
    title = "模型服务请求失败";
    provider = httpMatch[1].trim();
    httpStatus = httpMatch[2];
  } else if (markerMatch) {
    title = "当前回复生成失败";
  } else if (legacyMatch) {
    title = "当前回复生成失败";
    if (legacyMatch[1]?.trim()) {
      unparsedLines.push(legacyMatch[1].trim());
    }
  } else if (
    FORMATTED_PROVIDER_HEADER_RE.test(firstLine) ||
    FORMATTED_DEFAULT_HEADER_RE.test(firstLine)
  ) {
    title = firstLine;
  } else {
    bodyStart = 0;
  }

  let collectingMessage = false;
  for (let index = bodyStart; index < rawLines.length; index += 1) {
    const rawLine = rawLines[index];
    const trimmed = rawLine.trim();
    if (!trimmed) {
      if (collectingMessage && messageLines.length > 0) messageLines.push("");
      continue;
    }

    let matched: RegExpMatchArray | null;
    if ((matched = trimmed.match(/^(?:上游类型|错误类型)\s*[：:]\s*(.+)$/))) {
      collectingMessage = false;
      const value = meaningfulValue(matched[1]);
      if (value && !errorType) errorType = value;
    } else if ((matched = trimmed.match(/^错误代码\s*[：:]\s*(.+)$/))) {
      collectingMessage = false;
      const value = meaningfulValue(matched[1]);
      if (value) {
        if (!errorType) errorType = value;
        else extraDetailEntries.push({ label: "错误代码", value });
      }
    } else if ((matched = trimmed.match(/^(?:上游信息|错误信息)\s*[：:]\s*(.*)$/))) {
      collectingMessage = true;
      if (matched[1].trim()) messageLines.push(matched[1].trim());
    } else if ((matched = trimmed.match(/^异常类型\s*[：:]\s*(.+)$/))) {
      collectingMessage = false;
      const value = meaningfulValue(matched[1]);
      if (value) exceptionType = value;
    } else if ((matched = trimmed.match(/^(?:异常阶段|发生阶段)\s*[：:]\s*(.+)$/))) {
      collectingMessage = false;
      const value = meaningfulValue(matched[1]);
      if (value) stage = value;
    } else if ((matched = trimmed.match(/^(?:Provider|服务商|接口类型)\s*[：:]\s*(.+)$/i))) {
      collectingMessage = false;
      const value = meaningfulValue(matched[1]);
      if (value && !provider) provider = value;
    } else if ((matched = trimmed.match(/^(?:HTTP\s*状态码|状态码)\s*[：:]\s*(\d{3})$/i))) {
      collectingMessage = false;
      if (!httpStatus) httpStatus = matched[1];
    } else if ((matched = trimmed.match(/^(?:请求\s*ID|Request\s*ID|request_id)\s*[：:]\s*(.+)$/i))) {
      collectingMessage = false;
      pushUnique(requestIds, matched[1]);
    } else if (
      (matched = trimmed.match(
        /^(?:诊断\s*ID|Diagnostic\s*ID|diagnostic_id|Trace\s*ID|trace_id|CF-Ray)\s*[：:]\s*(.+)$/i,
      ))
    ) {
      collectingMessage = false;
      pushUnique(diagnosticIds, matched[1]);
    } else if (collectingMessage) {
      messageLines.push(rawLine.trimEnd());
    } else {
      unparsedLines.push(rawLine.trimEnd());
    }
  }

  while (messageLines.length > 0 && !messageLines[messageLines.length - 1].trim()) {
    messageLines.pop();
  }

  if (diagnostic) {
    const outerError = asRecord(diagnostic.error);
    const innerError = asRecord(outerError?.error);

    if (!httpStatus) {
      httpStatus =
        statusFromJson(diagnostic.status) ??
        statusFromJson(diagnostic.http_status) ??
        statusFromJson(diagnostic.status_code) ??
        statusFromJson(diagnostic.upstream_status);
    }
    if (!provider && !FORMATTED_PROVIDER_HEADER_RE.test(title)) {
      provider = meaningfulValue(
        nonEmptyString(diagnostic.provider) ?? nonEmptyString(diagnostic.api_type),
      );
    }
    if (!errorType) {
      const candidateType =
        meaningfulValue(nonEmptyString(innerError?.type)) ??
        (innerError ? undefined : meaningfulValue(nonEmptyString(outerError?.type))) ??
        meaningfulValue(nonEmptyString(diagnostic.error_type)) ??
        meaningfulValue(nonEmptyString(diagnostic.type));
      if (candidateType && candidateType.toLowerCase() !== "error") {
        errorType = candidateType;
      }
    }
    if (!exceptionType) {
      exceptionType = meaningfulValue(
        nonEmptyString(diagnostic.exception_type) ?? nonEmptyString(diagnostic.exception),
      );
    }
    if (!stage) {
      stage = meaningfulValue(
        nonEmptyString(diagnostic.stage) ?? nonEmptyString(diagnostic.phase),
      );
    }
    if (messageLines.length === 0 && unparsedLines.length === 0) {
      const fallbackMessage =
        nonEmptyString(innerError?.message) ??
        nonEmptyString(outerError?.message) ??
        nonEmptyString(diagnostic.upstream_message) ??
        nonEmptyString(diagnostic.message);
      if (fallbackMessage) messageLines.push(fallbackMessage);
    }

    const requestIdKeys = [
      "request_id",
      "requestId",
      "requestid",
      "request-id",
      "x-request-id",
      "x_request_id",
      "request_ids",
    ];
    const diagnosticIdKeys = [
      "diagnostic_id",
      "diagnosticId",
      "trace_id",
      "traceId",
      "x-correlation-id",
      "correlation_id",
      "cf-ray",
    ];
    collectIdField(requestIds, diagnostic, requestIdKeys);
    collectIdField(requestIds, outerError, requestIdKeys);
    collectIdField(requestIds, innerError, requestIdKeys);
    collectIdField(diagnosticIds, diagnostic, diagnosticIdKeys);
    collectIdField(diagnosticIds, outerError, diagnosticIdKeys);
    collectIdField(diagnosticIds, innerError, diagnosticIdKeys);

    if (diagnostic.body_truncated === true) {
      extraDetailEntries.push({ label: "响应状态", value: "原始响应已截断" });
    }
  }

  let cleanedMessage: string | undefined;
  if (messageLines.length > 0) {
    const extracted = extractInlineIds(messageLines.join("\n"));
    cleanedMessage = extracted.cleaned;
    for (const id of extracted.requestIds) pushUnique(requestIds, id);
    for (const id of extracted.diagnosticIds) pushUnique(diagnosticIds, id);
  }

  const combinedParts = [cleanedMessage, unparsedLines.join("\n").trim()].filter(
    (part): part is string => Boolean(part && part.length > 0),
  );
  const combinedMessage = combinedParts.length > 0 ? combinedParts.join("\n") : undefined;
  const message = combinedMessage && combinedMessage !== title ? combinedMessage : undefined;

  const detailItems: GenerationErrorDetailItem[] = [];
  if (requestIds.length > 0) {
    detailItems.push({ label: "Request ID", values: requestIds, mono: true });
  }
  if (diagnosticIds.length > 0) {
    detailItems.push({ label: "诊断 ID", values: diagnosticIds, mono: true });
  }
  for (const entry of extraDetailEntries) {
    detailItems.push({ label: entry.label, values: [entry.value], mono: entry.label === "错误代码" });
  }

  return {
    title,
    provider,
    httpStatus,
    errorType,
    exceptionType,
    stage,
    message,
    detailItems,
    rawDiagnosticJson,
    hasDetails: detailItems.length > 0 || rawDiagnosticJson !== undefined,
    copyText,
  };
}
