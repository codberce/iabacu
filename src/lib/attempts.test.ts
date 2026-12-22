import { describe, expect, it } from "vitest";
import {
  ACTIVE_PROGRESS_USER_KEY,
  ATTEMPTS_STORAGE_KEY,
  ATTEMPTS_UPDATED_EVENT,
  activateProgressUser,
  bestScoreForExam,
  deactivateProgressUser,
  loadAttempts,
  mergeAttemptRecords,
  parseAttemptStore,
  recordManualAttempt,
  saveGradingAttempt,
  saveAttemptRecord,
  writeSyncedAttemptStore,
} from "./attempts";
import { attemptRecordSchema } from "./schemas";

const gradeResult = {
  totalScore: 9.6,
  rawPoints: 96,
  confidence: 0.9,
  breakdown: [
    {
      section: "Subiectul I",
      item: "1",
      maxPoints: 5,
      awardedPoints: 5,
      feedback: "Corect.",
    },
  ],
  unclearWorkWarnings: [],
  manualReviewNotes: [],
};

class MemoryStorage {
  private values = new Map<string, string>();

  getItem(key: string) {
    return this.values.get(key) ?? null;
  }

  setItem(key: string, value: string) {
    this.values.set(key, value);
  }

  removeItem(key: string) {
    this.values.delete(key);
  }
}

describe("attempt storage", () => {
  it("returns an empty v1 store for invalid data", () => {
    expect(parseAttemptStore("not-json")).toEqual({ version: 1, attempts: [] });
    expect(parseAttemptStore(null)).toEqual({ version: 1, attempts: [] });
  });

  it("saves and reads attempts from the requested localStorage key", () => {
    const storage = new MemoryStorage();
    saveAttemptRecord(
      {
        id: "attempt-1",
        examId: "exam-1",
        score: 9.6,
        createdAt: "2026-07-07T10:00:00.000Z",
        source: "ai",
        gradeResult,
      },
      storage,
    );

    expect(storage.getItem(ATTEMPTS_STORAGE_KEY)).toContain("attempt-1");
    expect(loadAttempts(storage)).toHaveLength(1);
    expect(bestScoreForExam("exam-1", loadAttempts(storage))).toBe(9.6);
  });

  it("updates one automatic attempt as a grading result is adjusted", () => {
    const storage = new MemoryStorage();
    const gradedAt = "2026-07-19T10:00:00.000Z";

    saveGradingAttempt("exam-1", gradeResult, gradedAt, storage);
    saveGradingAttempt(
      "exam-1",
      { ...gradeResult, totalScore: 9.8, rawPoints: 98 },
      gradedAt,
      storage,
    );

    expect(loadAttempts(storage)).toHaveLength(1);
    expect(bestScoreForExam("exam-1", loadAttempts(storage))).toBe(9.8);
  });

  it("saves manual points anonymously and notifies the existing sync listener", () => {
    const storage = new MemoryStorage();
    const updates: string[] = [];
    window.addEventListener(ATTEMPTS_UPDATED_EVENT, (event) => {
      updates.push((event as CustomEvent).detail.source);
    }, { once: true });
    recordManualAttempt({ examId: "bac", score: 85.5, durationSec: 7200, note: "  Revăd II  " }, storage);

    expect(updates).toEqual(["local"]);
    expect(loadAttempts(storage)).toEqual([{
      id: "manual:bac",
      source: "manual",
      examId: "bac",
      score: 85.5,
      maxScore: 100,
      durationSec: 7200,
      note: "Revăd II",
      createdAt: expect.any(String),
    }]);
    expect(activateProgressUser("first", storage)).toHaveLength(1);
    recordManualAttempt({ examId: "bac", score: 0 }, storage);
    expect(loadAttempts(storage)).toMatchObject([{ source: "manual", score: 0 }]);
    expect(bestScoreForExam("bac", loadAttempts(storage))).toBe(0);
    deactivateProgressUser(storage);
    expect(loadAttempts(storage)).toEqual([]);
    expect(activateProgressUser("second", storage)).toEqual([]);
    expect(activateProgressUser("first", storage)).toMatchObject([{ score: 0 }]);
  });

  it("compares grades with manual points on different scales and keeps AI history intact", () => {
    const storage = new MemoryStorage();
    const { attempts: [ai] } = saveGradingAttempt(
      "olympiad", gradeResult, "2024-07-07T10:00:00.000Z", storage,
    );
    recordManualAttempt({ examId: "olympiad", score: 21, maxScore: 28 }, storage);
    expect(bestScoreForExam("olympiad", loadAttempts(storage))).toBe(9.6);
    recordManualAttempt({ examId: "olympiad", score: 28, maxScore: 28 }, storage);
    const attempts = loadAttempts(storage);
    expect(attempts).toEqual([expect.objectContaining({ score: 28, maxScore: 28 }), ai]);
    expect(bestScoreForExam("olympiad", attempts)).toBe(10);
    expect(bestScoreForExam("other", attempts)).toBeUndefined();
    expect(mergeAttemptRecords(attempts, [ai])).toEqual(attempts);
  });

  it("accepts manual records without a grade result or explicit maximum while preserving legacy AI validation", () => {
    const common = { id: "a", examId: "bac", createdAt: "2026-07-07T10:00:00.000Z" };
    const manual = { ...common, source: "manual", score: 100, note: "x".repeat(240) };
    expect(attemptRecordSchema.parse(manual)).toEqual({ ...manual, maxScore: 100 });
    const ai = { ...common, source: "ai", score: 9.6, gradeResult };
    expect(attemptRecordSchema.parse(ai)).toEqual(ai);
    expect(attemptRecordSchema.safeParse({ ...ai, gradeResult: undefined }).success).toBe(false);
    expect(attemptRecordSchema.safeParse({ ...ai, score: 96 }).success).toBe(false);
    const records = [ai, { ...manual, score: 101 }];
    expect(parseAttemptStore(JSON.stringify(records)).attempts).toEqual([ai]);
    expect(parseAttemptStore(JSON.stringify({ version: 1, attempts: records })).attempts).toEqual([ai]);
  });

  it.each([
    { score: -1 }, { score: 100.01 }, { score: NaN }, { score: Infinity },
    { score: 29, maxScore: 28 }, { score: 0, maxScore: 0 },
    { score: 20, durationSec: -1 }, { score: 20, durationSec: 0.5 },
    { score: 20, note: "x".repeat(241) },
  ])("rejects invalid manual points or metadata before writing ($score)", (input) => {
    const storage = new MemoryStorage();
    recordManualAttempt({ examId: "exam", score: 70 }, storage);
    expect(() => recordManualAttempt({ examId: "exam", ...input }, storage)).toThrow();
    expect(loadAttempts(storage)).toMatchObject([{ score: 70 }]);
  });

  it("migrates anonymous progress into an isolated account cache", () => {
    const storage = new MemoryStorage();
    saveAttemptRecord(
      {
        id: "anonymous-attempt",
        examId: "exam-1",
        score: 9.6,
        createdAt: "2026-07-07T10:00:00.000Z",
        source: "ai",
        gradeResult,
      },
      storage,
    );

    expect(activateProgressUser("user-1", storage)).toHaveLength(1);
    expect(storage.getItem(ACTIVE_PROGRESS_USER_KEY)).toBe("user-1");
    expect(loadAttempts(storage)[0]?.id).toBe("anonymous-attempt");
    expect(storage.getItem(ATTEMPTS_STORAGE_KEY)).toBe(
      JSON.stringify({ version: 1, attempts: [] }),
    );

    deactivateProgressUser(storage);
    expect(loadAttempts(storage)).toEqual([]);
  });

  it("deduplicates merged local and remote attempts", () => {
    const attempt = {
      id: "attempt-1",
      examId: "exam-1",
      score: 9.6,
      createdAt: "2026-07-07T10:00:00.000Z",
      source: "ai" as const,
      gradeResult,
    };
    expect(mergeAttemptRecords([attempt], [attempt])).toEqual([attempt]);
  });

  it("notifies open views when synced attempts replace the account cache", () => {
    const storage = new MemoryStorage();
    let updateSource: string | undefined;
    const handleUpdate = (event: Event) => {
      updateSource = (event as CustomEvent<{ source?: string }>).detail?.source;
    };
    window.addEventListener("iabacu:attempts-updated", handleUpdate, { once: true });

    writeSyncedAttemptStore({
      version: 1,
      attempts: [{
        id: "synced-attempt",
        examId: "exam-1",
        score: 1,
        createdAt: "2026-07-19T10:00:00.000Z",
        source: "ai",
        gradeResult: { ...gradeResult, totalScore: 1, rawPoints: 10 },
      }],
    }, storage);

    expect(loadAttempts(storage)[0]?.id).toBe("synced-attempt");
    expect(updateSource).toBe("sync");
  });
});
