import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AiCategory } from "./ai-capacity";

describe("AI capacity", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubEnv("AI_MAX_CONCURRENT_REQUESTS", "3");
    vi.stubEnv("AI_MAX_CONCURRENT_GRADING", "1");
    vi.stubEnv("AI_MAX_REQUESTS_PER_MINUTE", "10");
    vi.stubGlobal("iabacuAiCapacity", undefined);
    vi.resetModules();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  async function capacity() {
    const { acquireAiSlot, getAiCapacitySnapshot } = await import("./ai-capacity");
    function acquire(category: AiCategory) {
      const slot = acquireAiSlot(category);
      if (!slot.ok) throw new Error(`Unexpected rejection: ${slot.response.status}`);
      return slot.release;
    }
    function reject(category: AiCategory) {
      const slot = acquireAiSlot(category);
      if (slot.ok) throw new Error("Expected capacity rejection");
      return slot.response;
    }
    return { acquire, reject, snapshot: getAiCapacitySnapshot };
  }

  it("limits simultaneous grading while preserving capacity for chat and coaching", async () => {
    const { acquire, reject, snapshot } = await capacity();
    const release = acquire("grading");
    const busy = reject("grading");
    expect(busy.status).toBe(503);
    expect(busy.headers.get("retry-after")).toBe("5");
    expect(busy.headers.get("cache-control")).toBe("no-store");
    await expect(busy.json()).resolves.toEqual({
      error: expect.stringContaining("Încearcă din nou"),
      retryable: true,
    });
    acquire("chat");
    acquire("coach");
    expect(reject("chat").status).toBe(503);
    expect(snapshot()).toMatchObject({ active: 3, grading: 1, requestsLastMinute: 3 });
    release();
    release();
    expect(snapshot()).toMatchObject({ active: 2, grading: 0, requestsLastMinute: 3 });
    acquire("grading");
    expect(snapshot().active).toBe(3);
  });

  it("shares the total limit across independently loaded AI route modules", async () => {
    vi.stubEnv("AI_MAX_CONCURRENT_REQUESTS", "1");
    const first = await capacity();
    const release = first.acquire("chat");
    vi.resetModules();
    const second = await capacity();
    expect(second.reject("grading").status).toBe(503);
    release();
    second.acquire("coach");
    expect(first.snapshot()).toMatchObject({ active: 1, requestsLastMinute: 2 });
  });

  it("counts admitted starts across categories for a rolling minute, even after release", async () => {
    vi.stubEnv("AI_MAX_REQUESTS_PER_MINUTE", "2");
    const { acquire, reject, snapshot } = await capacity();
    acquire("grading")();
    vi.advanceTimersByTime(10_500);
    acquire("coach")();
    const limited = reject("chat");
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBe("50");
    await expect(limited.json()).resolves.toMatchObject({ retryable: true });
    vi.advanceTimersByTime(49_499);
    expect(reject("chat").headers.get("retry-after")).toBe("1");
    vi.advanceTimersByTime(1);
    expect(snapshot().requestsLastMinute).toBe(1);
    acquire("chat")();
    expect(reject("chat").headers.get("retry-after")).toBe("11");
    vi.advanceTimersByTime(60_000);
    expect(snapshot().requestsLastMinute).toBe(0);
  });

  it("keeps long-running streams in the concurrency budget after their starts expire", async () => {
    const { acquire, reject, snapshot } = await capacity();
    const release = acquire("grading");
    vi.advanceTimersByTime(60_001);
    expect(reject("grading").status).toBe(503);
    expect(snapshot()).toMatchObject({ active: 1, grading: 1, requestsLastMinute: 0 });
    release();
    expect(snapshot().active).toBe(0);
  });

  it("falls back to finite limits for invalid configuration and caps grading at the total", async () => {
    vi.stubEnv("AI_MAX_CONCURRENT_REQUESTS", "invalid");
    vi.stubEnv("AI_MAX_CONCURRENT_GRADING", "-1");
    vi.stubEnv("AI_MAX_REQUESTS_PER_MINUTE", "0.5");
    const { snapshot } = await capacity();
    expect(snapshot()).toMatchObject({ maxConcurrent: 8, maxGrading: 2, maxPerMinute: 60 });
    vi.stubEnv("AI_MAX_CONCURRENT_REQUESTS", "1");
    expect(snapshot().maxGrading).toBe(1);
  });
});
