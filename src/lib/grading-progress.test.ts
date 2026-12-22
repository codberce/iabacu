import { afterEach, describe, expect, it, vi } from "vitest";
import { gradingProgress, gradingStageMessage } from "./grading-progress";
import {
  dismissGradingSession,
  getGradingSession,
  startGradingSession,
  stopGradingSession,
  subscribeGradingSession,
} from "./grading-session";

describe("grading progress", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("reports actual stages and only marks a finished grade as complete", () => {
    expect(gradingStageMessage("preparing")).toBe("Se pregătesc fotografiile");
    expect(gradingStageMessage("grading")).toBe("Se corectează lucrarea");
    expect(gradingStageMessage("done")).toBe("Rezultatul este gata");
    expect(gradingProgress("preparing")).toBe(0);
    expect(gradingProgress("grading")).toBe(50);
    expect(gradingProgress("done")).toBe(100);
  });

  it("never infers provider progress from elapsed time or image count", () => {
    for (const ms of [0, 5000, 9000, 60_000]) {
      expect(gradingStageMessage(ms)).toBe("Se corectează lucrarea");
      expect(gradingProgress(ms, 8)).toBe(gradingProgress("grading"));
      expect(gradingProgress(ms, 1)).toBe(gradingProgress("grading"));
    }
  });

  it("does not turn a cancelled upload into an error when the request rejects", async () => {
    const examId = "cancel-upload";
    const fetch = vi.fn((_url: string, init: RequestInit) => new Promise<Response>((_, reject) => {
      init.signal?.addEventListener("abort", () => reject(new DOMException("Stopped", "AbortError")));
    }));
    vi.stubGlobal("fetch", fetch);
    startGradingSession({ examId, userId: null, files: [] });
    await Promise.resolve();
    expect(fetch).toHaveBeenCalledOnce();
    expect(getGradingSession(examId)?.stage).toBe("grading");
    stopGradingSession(examId);
    await Promise.resolve();
    expect(getGradingSession(examId)).toMatchObject({ running: false, status: "aborted" });
    dismissGradingSession(examId);
  });

  it("stops synchronously, notifies once and ignores unfinished preparation", async () => {
    const examId = "cancel-test";
    const notify = vi.fn();
    const unsubscribe = subscribeGradingSession(examId, notify);
    startGradingSession({ examId, userId: null, files: [] });
    expect(getGradingSession(examId)).toMatchObject({ running: true, stage: "preparing" });
    stopGradingSession(examId);
    expect(getGradingSession(examId)).toMatchObject({ running: false, status: "aborted" });
    stopGradingSession(examId);
    await Promise.resolve();
    expect(notify).toHaveBeenCalledTimes(2);
    unsubscribe();
    dismissGradingSession(examId);
    expect(getGradingSession(examId)).toBeUndefined();
  });
});
