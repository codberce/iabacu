export type AiCategory = "grading" | "chat" | "coach";

type AiSlot =
  | { ok: true; release: () => void }
  | { ok: false; response: Response };

type CapacityState = {
  active: number;
  grading: number;
  starts: number[];
};

// Shared by all AI route bundles in this server process. Separate serverless
// instances have independent budgets. Public archive reads never take a slot.
const server = globalThis as typeof globalThis & { iabacuAiCapacity?: CapacityState };
const state: CapacityState = server.iabacuAiCapacity ??= { active: 0, grading: 0, starts: [] };
const windowMs = 60_000;

function ceiling(value: string | undefined, fallback: number) {
  const number = Number(value);
  return Number.isSafeInteger(number) && number > 0 ? number : fallback;
}

function snapshot(now: number) {
  let expired = 0;
  while (expired < state.starts.length && state.starts[expired] <= now - windowMs) expired++;
  if (expired) state.starts.splice(0, expired);

  const maxConcurrent = ceiling(process.env.AI_MAX_CONCURRENT_REQUESTS, 8);
  return {
    active: state.active,
    grading: state.grading,
    requestsLastMinute: state.starts.length,
    maxConcurrent,
    maxGrading: Math.min(maxConcurrent, ceiling(process.env.AI_MAX_CONCURRENT_GRADING, 2)),
    maxPerMinute: ceiling(process.env.AI_MAX_REQUESTS_PER_MINUTE, 60),
  };
}

export function getAiCapacitySnapshot() {
  return snapshot(Date.now());
}

function unavailable(status: 429 | 503, retryAfter: number): AiSlot {
  const error = status === 503
    ? "Serviciul AI este ocupat. Încearcă din nou în câteva secunde."
    : "Sunt prea multe cereri AI. Încearcă din nou în curând.";
  return {
    ok: false,
    response: Response.json(
      { error, retryable: true },
      { status, headers: { "Retry-After": String(retryAfter), "Cache-Control": "no-store" } },
    ),
  };
}

/** Release in finally, after the provider request or stream has finished. */
export function acquireAiSlot(category: AiCategory): AiSlot {
  const now = Date.now();
  const { active, grading, requestsLastMinute, maxConcurrent, maxGrading, maxPerMinute } = snapshot(now);
  if (requestsLastMinute >= maxPerMinute) {
    const next = state.starts[requestsLastMinute - maxPerMinute] + windowMs;
    return unavailable(429, Math.ceil((next - now) / 1000));
  }
  if (active >= maxConcurrent || (category === "grading" && grading >= maxGrading)) {
    return unavailable(503, 5);
  }

  state.active++;
  if (category === "grading") state.grading++;
  state.starts.push(now);
  let released = false;
  return {
    ok: true,
    release() {
      if (released) return;
      released = true;
      state.active--;
      if (category === "grading") state.grading--;
    },
  };
}
