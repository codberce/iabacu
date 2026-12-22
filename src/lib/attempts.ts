import {
  attemptRecordSchema,
  attemptStoreSchema,
  type AttemptRecord,
  type AttemptStore,
  type GradeResult,
} from "@/lib/schemas";

export const ATTEMPTS_STORAGE_KEY = "iabacu:v1:attempts";
export const ACTIVE_PROGRESS_USER_KEY = "iabacu:v2:active-progress-user";
export const ATTEMPTS_UPDATED_EVENT = "iabacu:attempts-updated";

type BrowserStorage = Pick<Storage, "getItem" | "setItem"> &
  Partial<Pick<Storage, "removeItem">>;

const emptyStore: AttemptStore = {
  version: 1,
  attempts: [],
};

function getStorage(storage?: BrowserStorage): BrowserStorage | undefined {
  if (storage) return storage;
  if (typeof window === "undefined") return undefined;
  return window.localStorage;
}

function accountStorageKey(userId: string): string {
  return `iabacu:v2:attempts:${userId}`;
}

function activeStorageKey(storage: BrowserStorage): string {
  const userId = storage.getItem(ACTIVE_PROGRESS_USER_KEY);
  return userId ? accountStorageKey(userId) : ATTEMPTS_STORAGE_KEY;
}

export type AttemptsUpdateSource = "local" | "sync";

export function notifyAttemptsUpdated(
  source: AttemptsUpdateSource = "local",
): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(
      new CustomEvent(ATTEMPTS_UPDATED_EVENT, { detail: { source } }),
    );
  }
}

export function parseAttemptStore(value: string | null): AttemptStore {
  if (!value) return emptyStore;
  try {
    const parsed = JSON.parse(value);
    const store = attemptStoreSchema.safeParse(parsed);
    if (store.success) return store.data;

    // Keep valid records if one entry in a legacy array or v1 cache is corrupt.
    const records = parsed?.version === 1 ? parsed.attempts : parsed;
    if (Array.isArray(records)) {
      const attempts: AttemptRecord[] = [];
      for (const item of records) {
        const attempt = attemptRecordSchema.safeParse(item);
        if (attempt.success) attempts.push(attempt.data);
      }
      return { version: 1, attempts };
    }
  } catch {
    return emptyStore;
  }

  return emptyStore;
}

export function loadAttemptStore(storage?: BrowserStorage): AttemptStore {
  try {
    const target = getStorage(storage);
    if (!target) return emptyStore;
    return parseAttemptStore(target.getItem(activeStorageKey(target)));
  } catch {
    // A browser that blocks local storage should still be able to show the paper.
    return emptyStore;
  }
}

export function loadAttempts(storage?: BrowserStorage): AttemptRecord[] {
  return loadAttemptStore(storage).attempts;
}

export function writeAttemptStore(
  store: AttemptStore,
  storage?: BrowserStorage,
): void {
  const target = getStorage(storage);
  if (!target) return;
  target.setItem(activeStorageKey(target), JSON.stringify(store));
}

export function writeSyncedAttemptStore(
  store: AttemptStore,
  storage?: BrowserStorage,
): void {
  writeAttemptStore(store, storage);
  notifyAttemptsUpdated("sync");
}

export function mergeAttemptRecords(
  ...collections: AttemptRecord[][]
): AttemptRecord[] {
  const attempts = new Map<string, AttemptRecord>();
  for (const collection of collections) {
    for (const value of collection) {
      const attempt = attemptRecordSchema.safeParse(value);
      if (!attempt.success) continue;
      const existing = attempts.get(attempt.data.id);
      if (
        !existing ||
        new Date(attempt.data.createdAt).getTime() >=
          new Date(existing.createdAt).getTime()
      ) {
        attempts.set(attempt.data.id, attempt.data);
      }
    }
  }
  return Array.from(attempts.values()).toSorted(
    (a, b) =>
      new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
}

export function activateProgressUser(
  userId: string,
  storage?: BrowserStorage,
): AttemptRecord[] {
  const target = getStorage(storage);
  if (!target) return [];

  const anonymous = parseAttemptStore(
    target.getItem(ATTEMPTS_STORAGE_KEY),
  ).attempts;
  const account = parseAttemptStore(
    target.getItem(accountStorageKey(userId)),
  ).attempts;
  const attempts = mergeAttemptRecords(account, anonymous);

  target.setItem(ACTIVE_PROGRESS_USER_KEY, userId);
  target.setItem(
    accountStorageKey(userId),
    JSON.stringify({ version: 1, attempts }),
  );
  target.setItem(ATTEMPTS_STORAGE_KEY, JSON.stringify(emptyStore));
  notifyAttemptsUpdated();
  return attempts;
}

export function deactivateProgressUser(storage?: BrowserStorage): void {
  const target = getStorage(storage);
  if (!target) return;
  if (target.removeItem) target.removeItem(ACTIVE_PROGRESS_USER_KEY);
  else target.setItem(ACTIVE_PROGRESS_USER_KEY, "");
  notifyAttemptsUpdated();
}

export function hasActiveProgressUser(storage?: BrowserStorage): boolean {
  return Boolean(getStorage(storage)?.getItem(ACTIVE_PROGRESS_USER_KEY));
}

export function saveAttemptRecord(
  attempt: AttemptRecord,
  storage?: BrowserStorage,
): AttemptStore {
  const validAttempt = attemptRecordSchema.parse(attempt);
  const current = loadAttemptStore(storage);
  const attempts = mergeAttemptRecords(current.attempts, [validAttempt]);
  const next = { version: 1 as const, attempts };
  writeAttemptStore(next, storage);
  notifyAttemptsUpdated();
  return next;
}

export function saveGradingAttempt(
  examId: string,
  gradeResult: GradeResult,
  createdAt: string,
  storage?: BrowserStorage,
): AttemptStore {
  return saveAttemptRecord(
    {
      id: `grading:${examId}:${createdAt}`,
      examId,
      score: gradeResult.totalScore,
      createdAt,
      source: "ai",
      gradeResult,
    },
    storage,
  );
}

type ManualAttemptInput = {
  examId: string;
  score: number;
  maxScore?: number;
  durationSec?: number;
  note?: string;
};

export function recordManualAttempt(
  { examId, score, maxScore = 100, durationSec, note }: ManualAttemptInput,
  storage?: BrowserStorage,
): AttemptStore {
  return saveAttemptRecord(
    {
      id: `manual:${examId}`,
      examId,
      source: "manual",
      createdAt: new Date().toISOString(),
      score,
      maxScore,
      durationSec,
      note: note?.trim() || undefined,
    },
    storage,
  );
}

// AI scores are grades out of 10. Keep manual points intact in storage and
// convert only when comparing attempts or applying grade thresholds.
export function attemptGrade(attempt: AttemptRecord): number {
  return attempt.source === "manual"
    ? (attempt.score / attempt.maxScore) * 10
    : attempt.score;
}

export function bestScoreForExam(
  examId: string,
  attempts: AttemptRecord[],
): number | undefined {
  return attempts
    .filter((attempt) => attempt.examId === examId)
    .reduce<number | undefined>(
      (best, attempt) => Math.max(best ?? 0, attemptGrade(attempt)),
      undefined,
    );
}
