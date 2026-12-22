import { NextResponse } from "next/server";
import { loadExamContext } from "@/lib/exam-context";
import {
  buildAiProviderGradePayload,
  collectStreamingGradeResponse,
  parseAiProviderGradeResponse,
  platformGradeContext,
} from "@/lib/grading";
import { capabilitiesForExam } from "@/lib/document-integrity";
import { getExamById } from "@/lib/exams";
import { getOlympiadWorkspaceByExamId } from "@/lib/competitions";
import { loadOlympiadContext } from "@/lib/olympiad-context";
import { normalizeAiProviderConfig, aiProviderHeaders } from "@/lib/ai-provider";
import { aiUsageErrorResponse, claimAiUsage } from "@/lib/ai-usage";
import type { AiUsageAllowance } from "@/lib/ai-usage";
import {
  RequestBodyTooLargeError,
  readBoundedFormData,
  requestBodyTooLarge,
  unsupportedContentType,
} from "@/lib/api-safety";
import { acquireAiSlot } from "@/lib/ai-capacity";
import {
  validateAndNormalizeWorkImage,
  WorkImageValidationError,
  type NormalizedWorkImage,
} from "@/lib/work-image-validation";
import {
  aiProviderSignal,
  captureAiMetrics,
  AI_PIPELINE_VERSION,
  aiRequestError,
  aiRequestHeaders,
  logAiRequest,
  safelyReleaseAiUsage,
} from "@/lib/ai-runtime";

export const runtime = "nodejs";
export const maxDuration = 60;

const maxFiles = 8;
const maxFileBytes = 7 * 1024 * 1024;
const maxTotalBytes = 28 * 1024 * 1024;
const maxPixels = 40_000_000;
const maxEdge = 2048;

function jsonError(
  message: string,
  status: number,
  headers?: Record<string, string>,
) {
  return NextResponse.json({ error: message }, { status, headers });
}

function getEnv() {
  const apiKey = process.env.AI_PROVIDER_API_KEY;
  const apiUrl = process.env.AI_PROVIDER_API_URL;
  const model = process.env.AI_PROVIDER_MODEL;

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

  if (unsupportedContentType(request, "multipart/form-data")) {
    return jsonError("Tip de conținut neacceptat.", 415);
  }
  if (requestBodyTooLarge(request, "multipart")) {
    return jsonError("Cererea depășește limita de dimensiune.", 413);
  }

  let formData: FormData;
  try {
    formData = await readBoundedFormData(request);
  } catch (error) {
    if (error instanceof RequestBodyTooLargeError) {
      return jsonError(error.message, 413);
    }
    return jsonError("Formular invalid.", 400);
  }

  const examId = String(formData.get("examId") ?? "");
  const olympiadWorkspace = getOlympiadWorkspaceByExamId(examId);
  const exam = olympiadWorkspace?.exam ?? getExamById(examId);
  if (!exam) return jsonError("Examen necunoscut.", 404);

  if (!capabilitiesForExam(exam).canUseAiGrading) {
    return jsonError(
      "Corectarea AI nu este disponibilă pentru această probă. Subiectul și baremul trebuie să fie verificate împreună.",
      422,
    );
  }

  const files = formData
    .getAll("work")
    .filter((value): value is File => value instanceof File);

  if (files.length === 0) return jsonError("Încarcă cel puțin o poză.", 400);
  if (files.length > maxFiles) {
    return jsonError(`Poți încărca maximum ${maxFiles} poze.`, 400);
  }

  const totalBytes = files.reduce((sum, file) => sum + file.size, 0);
  if (totalBytes > maxTotalBytes) {
    return jsonError("Pozele depășesc limita totală de 28 MB.", 413);
  }

  const images: NormalizedWorkImage[] = [];
  try {
    // Decode sequentially to avoid multiplying Sharp's peak memory use when a
    // student uploads several high-resolution phone photos at once.
    for (const file of files) {
      images.push(await validateAndNormalizeWorkImage(file, {
        maxBytes: maxFileBytes,
        maxPixels,
        maxEdge,
      }));
    }
  } catch (error) {
    if (error instanceof WorkImageValidationError) {
      return jsonError(error.message, error.status);
    }
    return jsonError("Imaginea nu poate fi procesată.", 400);
  }

  const slot = acquireAiSlot("grading");
  if (!slot.ok) return slot.response;

  const metrics = { model: env.model };
  let allowance: AiUsageAllowance | undefined;
  try {
    try {
      allowance = await claimAiUsage("corrector", files.length > 4 ? 5 : 3);
    } catch (error) {
      const response = aiUsageErrorResponse(error);
      if (response) return response;
      return jsonError("Nu am putut verifica limita zilnică.", 500);
    }

    const context =
      platformGradeContext(exam) ??
      (olympiadWorkspace
        ? await loadOlympiadContext(
            exam.id,
            olympiadWorkspace.subjectDocument,
            olympiadWorkspace.solutionDocument,
          )
        : await loadExamContext(exam.contextPath));
    if (context.examId !== exam.id) {
      await safelyReleaseAiUsage("corrector", allowance);
      return jsonError("Documentele nu corespund examenului selectat.", 422);
    }
    const payload = buildAiProviderGradePayload(
      env.endpointKind,
      env.model,
      exam,
      context,
      images,
    );

    const response = await fetch(env.apiUrl, {
      method: "POST",
      headers: aiProviderHeaders(env),
      body: JSON.stringify(payload),
      signal: aiProviderSignal(request, 58_000),
    });

    if (!response.ok) {
      await safelyReleaseAiUsage("corrector", allowance);
      logAiRequest({
        requestId,
        feature: "corrector",
        ...metrics,
        status: "provider_error",
        startedAt,
        examId,
        inputBytes: totalBytes,
        imageCount: files.length,
        providerStatus: response.status,
      });
      return jsonError(
        response.status === 429
          ? "Serviciul AI este momentan aglomerat. Încearcă din nou."
          : "Serviciul AI nu a putut finaliza corectarea. Încearcă din nou.",
        502,
        allowance ? aiRequestHeaders(allowance, requestId) : undefined,
      );
    }

    const contentType = response.headers.get("content-type") ?? "";
    const providerResponse = contentType.includes("text/event-stream")
      ? await collectStreamingGradeResponse(response, (event) => captureAiMetrics(metrics, event))
      : await response.json();
    captureAiMetrics(metrics, providerResponse);

    const parsedResult = parseAiProviderGradeResponse(providerResponse, exam, images.length);
    const result = {
      ...parsedResult,
      model: metrics.model,
      pipelineVersion: AI_PIPELINE_VERSION,
    };
    logAiRequest({
      requestId,
      feature: "corrector",
      ...metrics,
      status: "success",
      startedAt,
      examId,
      inputBytes: totalBytes,
      imageCount: files.length,
    });
    return NextResponse.json(
      { result },
      {
        headers: allowance
          ? aiRequestHeaders(allowance, requestId)
          : undefined,
      },
    );
  } catch (error) {
    await safelyReleaseAiUsage("corrector", allowance);
    const failure = aiRequestError(
      error,
      "Corectarea nu a putut fi finalizată. Încearcă din nou.",
    );
    logAiRequest({
      requestId,
      feature: "corrector",
      ...metrics,
      status: "invalid_output",
      startedAt,
      examId,
      inputBytes: totalBytes,
      imageCount: files.length,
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
