import { NextResponse } from "next/server";
import {
  baremChatRequestSchema,
  baremChatGroundingHeaders,
  buildBaremChatPayload,
  parseAiChatMessage,
} from "@/lib/barem-chat";
import { getOlympiadWorkspaceByExamId } from "@/lib/competitions";
import { loadExamContext } from "@/lib/exam-context";
import { capabilitiesForExam } from "@/lib/document-integrity";
import { getExamById } from "@/lib/exams";
import { buildOlympiadBaremChatPayload } from "@/lib/olympiad-barem-chat";
import { loadOlympiadContext } from "@/lib/olympiad-context";
import { normalizeAiProviderConfig, aiProviderHeaders } from "@/lib/ai-provider";
import {
  RequestBodyTooLargeError,
  readBoundedText,
  requestBodyTooLarge,
  unsupportedContentType,
} from "@/lib/api-safety";
import { acquireAiSlot } from "@/lib/ai-capacity";
import { aiUsageErrorResponse, claimAiUsage } from "@/lib/ai-usage";
import type { AiUsageAllowance } from "@/lib/ai-usage";
import {
  aiProviderSignal,
  captureAiMetrics,
  aiRequestError,
  aiRequestHeaders,
  logAiRequest,
  safelyReleaseAiUsage,
} from "@/lib/ai-runtime";

export const runtime = "nodejs";
export const maxDuration = 45;

function jsonError(
  message: string,
  status: number,
  headers?: Record<string, string>,
) {
  return NextResponse.json({ error: message }, { status, headers });
}

function getEnv() {
  const apiKey = process.env.AI_PROVIDER_API_KEY;
  const apiUrl =
    process.env.AI_PROVIDER_CHAT_API_URL ?? process.env.AI_PROVIDER_API_URL;
  const model =
    process.env.AI_PROVIDER_CHAT_MODEL ?? process.env.AI_PROVIDER_MODEL;

  if (!apiUrl || !model) {
    throw new Error(
      "Configurația furnizorului AI este incompletă.",
    );
  }

  return normalizeAiProviderConfig({ apiKey: apiKey ?? "", apiUrl, model });
}

export async function POST(request: Request) {
  const requestId = crypto.randomUUID();
  const startedAt = Date.now();
  let env: ReturnType<typeof getEnv>;
  try {
    env = getEnv();
  } catch (error) {
    return jsonError(error instanceof Error ? error.message : "Env invalid.", 500);
  }

  if (unsupportedContentType(request, "application/json")) {
    return NextResponse.json(
      { error: "Conținutul cererii nu este acceptat." },
      { status: 415 },
    );
  }
  if (requestBodyTooLarge(request, "json")) {
    return NextResponse.json(
      { error: "Corpul cererii depășește limita." },
      { status: 413 },
    );
  }

  let payload: unknown;
  try {
    payload = JSON.parse(await readBoundedText(request));
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      return NextResponse.json(
        { error: "Corpul cererii depășește limita." },
        { status: 413 },
      );
    }
    return jsonError("JSON invalid.", 400);
  }

  const parsed = baremChatRequestSchema.safeParse(payload);
  if (!parsed.success) return jsonError("Cerere invalida.", 400);

  const olympiadWorkspace = getOlympiadWorkspaceByExamId(parsed.data.examId);
  const exam = olympiadWorkspace?.exam ?? getExamById(parsed.data.examId);
  if (!exam) return jsonError("Examen necunoscut.", 404);

  if (!capabilitiesForExam(exam).canUseRubricAssistant) {
    return jsonError("Explicațiile nu sunt disponibile pentru această probă. Subiectul și baremul trebuie să fie verificate împreună.", 422);
  }

  const slot = acquireAiSlot("chat");
  if (!slot.ok) return slot.response;

  const metrics = { model: env.model };
  let allowance: AiUsageAllowance | undefined;
  try {
    try {
      allowance = await claimAiUsage("question");
    } catch (error) {
      const response = aiUsageErrorResponse(error);
      if (response) return response;
      return jsonError("Nu am putut verifica limita zilnică.", 500);
    }

    const context = olympiadWorkspace
      ? await loadOlympiadContext(
          exam.id,
          olympiadWorkspace.subjectDocument,
          olympiadWorkspace.solutionDocument,
        )
      : await loadExamContext(exam.contextPath);
    if (context.examId !== exam.id) {
      await safelyReleaseAiUsage("question", allowance);
      return jsonError("Documentele nu corespund examenului selectat.", 422);
    }
    const contextHeaders = baremChatGroundingHeaders(
      context,
      parsed.data.messages,
    );
    const providerPayload = olympiadWorkspace
      ? buildOlympiadBaremChatPayload(
          env.endpointKind,
          env.model,
          exam,
          context,
          parsed.data.messages,
        )
      : buildBaremChatPayload(
          env.endpointKind,
          env.model,
          exam,
          context,
          parsed.data.messages,
        );

    const response = await fetch(env.apiUrl, {
      method: "POST",
      headers: aiProviderHeaders(env),
      body: JSON.stringify(providerPayload),
      signal: aiProviderSignal(request, 40_000),
    });

    if (!response.ok) {
      await safelyReleaseAiUsage("question", allowance);
      logAiRequest({
        requestId,
        feature: "question",
        ...metrics,
        status: "provider_error",
        startedAt,
        examId: exam.id,
        providerStatus: response.status,
      });
      return jsonError(
        response.status === 429
          ? "Serviciul AI este momentan aglomerat. Încearcă din nou."
          : "Serviciul AI nu a putut genera explicația. Încearcă din nou.",
        502,
        allowance ? aiRequestHeaders(allowance, requestId) : undefined,
      );
    }

    const body = await response.json();
    captureAiMetrics(metrics, body);
    const message = parseAiChatMessage(body);
    logAiRequest({
      requestId,
      feature: "question",
      ...metrics,
      status: "success",
      startedAt,
      examId: exam.id,
    });
    return NextResponse.json(
      { message },
      {
        headers: allowance
          ? {
              ...contextHeaders,
              ...aiRequestHeaders(allowance, requestId),
            }
          : contextHeaders,
      },
    );
  } catch (error) {
    await safelyReleaseAiUsage("question", allowance);
    const failure = aiRequestError(
      error,
      "Explicația nu a putut fi generată. Încearcă din nou.",
    );
    logAiRequest({
      requestId,
      feature: "question",
      ...metrics,
      status: "error",
      startedAt,
      examId: exam.id,
    });
    return jsonError(
      failure.message,
      failure.status,
      allowance ? aiRequestHeaders(allowance, requestId) : undefined,
    );
  } finally {
    slot.release();
  }
}
