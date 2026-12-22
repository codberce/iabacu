import {
  aiUsageHeaders,
  releaseAiUsage,
  type AiFeature,
  type AiUsageAllowance,
} from "@/lib/ai-usage";

export const AI_PIPELINE_VERSION = "2026-07-17.1";

export function aiRequestHeaders(
  allowance: AiUsageAllowance,
  requestId: string,
) {
  return {
    ...aiUsageHeaders(allowance),
    "x-ai-request-id": requestId,
    "x-ai-pipeline-version": AI_PIPELINE_VERSION,
  };
}

export function aiProviderSignal(request: Request, timeoutMs: number) {
  return AbortSignal.any([
    request.signal,
    AbortSignal.timeout(timeoutMs),
  ]);
}

export function aiRequestError(error: unknown, fallback: string) {
  if (error instanceof Error && error.name === "IncompleteGradeResponseError") {
    return {
      message:
        "Corectarea AI s-a oprit înainte să acopere toată lucrarea. Încearcă din nou; această încercare nu consumă din limita zilnică.",
      status: 502,
    } as const;
  }
  if (error instanceof DOMException && error.name === "TimeoutError") {
    return {
      message: "Serviciul AI a răspuns prea greu. Încearcă din nou.",
      status: 504,
    } as const;
  }
  if (error instanceof DOMException && error.name === "AbortError") {
    return {
      message: "Cererea AI a fost oprită.",
      status: 408,
    } as const;
  }
  return { message: fallback, status: 500 } as const;
}

export async function safelyReleaseAiUsage(
  feature: AiFeature,
  allowance: AiUsageAllowance | undefined,
) {
  if (!allowance || allowance.unlimited) return;
  try {
    await releaseAiUsage(feature, allowance);
  } catch (error) {
    console.error("ai_usage_release_failed", {
      feature,
      error: error instanceof Error ? error.name : "unknown",
    });
  }
}

export type AiProviderMetrics = {
  model: string;
  inputTokens?: number;
  outputTokens?: number;
};

function record(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === "object" ? value as Record<string, unknown> : undefined;
}

// OpenAI reports usage on the response or a final choices-free chunk.
// Anthropic splits the counters between message_start and message_delta.
export function captureAiMetrics(metrics: AiProviderMetrics, value: unknown) {
  const event = record(value);
  if (!event) return;
  const message = record(event.message) ?? record(event.response);
  const model = event.model ?? message?.model;
  if (typeof model === "string" && model.trim()) metrics.model = model.trim();
  const usage = record(event.usage ?? message?.usage);
  if (!usage) return;
  const input = usage.input_tokens ?? usage.prompt_tokens;
  const output = usage.output_tokens ?? usage.completion_tokens;
  if (typeof input === "number" && Number.isSafeInteger(input) && input >= 0) metrics.inputTokens = input;
  if (typeof output === "number" && Number.isSafeInteger(output) && output >= 0) metrics.outputTokens = output;
}

export function logAiRequest(event: AiProviderMetrics & {
  requestId: string;
  feature: AiFeature;
  status:
    | "success"
    | "provider_error"
    | "invalid_output"
    | "error";
  startedAt: number;
  examId: string;
  inputBytes?: number;
  imageCount?: number;
  providerStatus?: number;
}) {
  console.info("ai_request", {
    imageCount: 0,
    ...event,
    outcome: event.status,
    pipelineVersion: AI_PIPELINE_VERSION,
    durationMs: Date.now() - event.startedAt,
  });
}
