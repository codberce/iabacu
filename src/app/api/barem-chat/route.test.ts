// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { exams } from "@/lib/exams";
import * as catalog from "@/lib/exams";

vi.mock("@/lib/ai-usage", () => ({
  claimAiUsage: vi.fn(async () => ({
    unlimited: false,
    used: 1,
    remaining: 9,
    limit: 10,
  })),
  releaseAiUsage: vi.fn(async () => undefined),
  aiUsageHeaders: vi.fn(() => ({
    "x-ai-limit": "10",
    "x-ai-remaining": "9",
  })),
  aiUsageErrorResponse: vi.fn(() => null),
}));

import { POST } from "./route";
import { claimAiUsage, releaseAiUsage } from "@/lib/ai-usage";

function setValidEnv() {
  vi.stubEnv("AI_PROVIDER_API_KEY", "test-key");
  vi.stubEnv("AI_PROVIDER_API_URL", "https://api.example.test/v1/chat/completions");
  vi.stubEnv("AI_PROVIDER_CHAT_API_URL", "https://chat.example.test/v1/chat/completions");
  vi.stubEnv("AI_PROVIDER_CHAT_MODEL", "example-chat-model");
}

function chatRequest(body: unknown) {
  return new Request("http://localhost/api/barem-chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe.skipIf(exams.length === 0)("barem chat API route", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setValidEnv();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("rejects a rubric identical to the question paper before claiming usage", async () => {
    vi.spyOn(catalog, "getExamById").mockReturnValueOnce({
      ...exams[0], baremPdfPath: exams[0].examPdfPath,
    });
    const response = await POST(chatRequest({
      examId: exams[0].id,
      messages: [{ role: "user", content: "Explică problema 1." }],
    }));
    expect(response.status).toBe(422);
    expect((await response.json()).error).toContain("baremul");
    expect(claimAiUsage).not.toHaveBeenCalled();
  });

  it("returns a model explanation for a valid request", async () => {
    const log = vi.spyOn(console, "info").mockImplementation(() => {});
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json({
          model: "actual-chat-model",
          usage: { input_tokens: 120, output_tokens: 31 },
          content: [{ type: "text", text: "Explicatie clara." }],
        }),
      ),
    );

    const response = await POST(
      chatRequest({
        examId: exams[0].id,
        messages: [{ role: "user", content: "Explica itemul 1." }],
      }),
    );

    expect(response.status).toBe(200);
    expect(log).toHaveBeenCalledWith("ai_request", expect.objectContaining({
      model: "actual-chat-model", outcome: "success", imageCount: 0,
      inputTokens: 120, outputTokens: 31,
    }));
    await expect(response.json()).resolves.toEqual({
      message: "Explicatie clara.",
    });
    expect(response.headers.get("x-ai-remaining")).toBe("9");
    expect(response.headers.get("x-ai-pipeline-version")).toBe(
      "2026-07-17.1",
    );
    expect(response.headers.get("x-ai-context-target")).toBe("itemul%201");
    expect(response.headers.get("x-ai-context-subject-pages")).not.toBeNull();
    expect(response.headers.get("x-ai-context-barem-pages")).not.toBeNull();
    expect(fetch).toHaveBeenCalledWith(
      "https://chat.example.test/v1/chat/completions",
      expect.objectContaining({
        body: expect.stringContaining("example-chat-model"),
        headers: expect.objectContaining({ authorization: "Bearer test-key" }),
      }),
    );
  });

  it("rejects invalid requests", async () => {
    const response = await POST(
      chatRequest({ examId: exams[0].id, messages: [] }),
    );
    expect(response.status).toBe(400);
  });

  it("returns a safe error and restores quota when the provider fails", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("private upstream error", { status: 503 })),
    );

    const response = await POST(
      chatRequest({
        examId: exams[0].id,
        messages: [{ role: "user", content: "Explică itemul 1." }],
      }),
    );

    expect(response.status).toBe(502);
    await expect(response.json()).resolves.toEqual({
      error: "Serviciul AI nu a putut genera explicația. Încearcă din nou.",
    });
    expect(releaseAiUsage).toHaveBeenCalledWith("question", expect.any(Object));
  });

  it("fails fast when env is missing", async () => {
    vi.stubEnv("AI_PROVIDER_API_URL", "");
    vi.stubEnv("AI_PROVIDER_CHAT_API_URL", "");
    const response = await POST(
      chatRequest({
        examId: exams[0].id,
        messages: [{ role: "user", content: "Explica." }],
      }),
    );
    expect(response.status).toBe(500);
  });

  it("rejects an unknown exam", async () => {
    const response = await POST(
      chatRequest({
        examId: "missing-exam",
        messages: [{ role: "user", content: "Explica." }],
      }),
    );
    expect(response.status).toBe(404);
  });

  it("rejects unsupported content type", async () => {
    const request = new Request("http://localhost/api/barem-chat", {
      method: "POST",
      headers: { "content-type": "text/plain" },
      body: JSON.stringify({
        examId: exams[0].id,
        messages: [{ role: "user", content: "Explica." }],
      }),
    });
    const response = await POST(request);
    expect(response.status).toBe(415);
    await expect(response.json()).resolves.toEqual({
      error: "Conținutul cererii nu este acceptat.",
    });
  });

  it("rejects request body exceeding size limit", async () => {
    const request = new Request("http://localhost/api/barem-chat", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "content-length": String(256 * 1024 + 1),
      },
    });
    const response = await POST(request);
    expect(response.status).toBe(413);
    await expect(response.json()).resolves.toEqual({
      error: "Corpul cererii depășește limita.",
    });
  });
});
