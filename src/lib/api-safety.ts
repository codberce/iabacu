import { NextResponse } from "next/server";

const maxJsonBodyBytes = 256 * 1024;
// Budget for the entire form, including boundaries and field headers, under
// the default Vercel Functions request limit of 4.5 MB. Self-hosted routes
// can still accept the existing 28 MiB of files plus multipart overhead.
export const VERCEL_SAFE_MULTIPART_BYTES = 4 * 1024 * 1024;

function multipartLimit() {
  return process.env.VERCEL === "1" ? VERCEL_SAFE_MULTIPART_BYTES : 32 * 1024 * 1024;
}

export function methodNotAllowed(allowed: readonly string[]) {
  return NextResponse.json(
    { error: "Metodă nepermisă." },
    { status: 405, headers: { Allow: allowed.join(", ") } },
  );
}

function declaredSizeExceeds(request: Request, limit: number) {
  const value = request.headers.get("content-length");
  return value !== null && (!/^\d+$/.test(value) || Number(value) > limit);
}

/** Fast rejection only. Use a bounded reader to enforce the actual byte limit. */
export function requestBodyTooLarge(request: Request, kind: "json" | "multipart") {
  return declaredSizeExceeds(request, kind === "json" ? maxJsonBodyBytes : multipartLimit());
}

export class RequestBodyTooLargeError extends Error {
  readonly status = 413;

  constructor() {
    super("Cererea depășește limita de dimensiune.");
  }
}

function boundedBody(request: Request, maxBytes: number) {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 0) {
    throw new RangeError("Invalid request byte limit");
  }
  if (declaredSizeExceeds(request, maxBytes)) {
    void request.body?.cancel().catch(() => {});
    throw new RequestBodyTooLargeError();
  }

  let bytes = 0;
  const body = request.body?.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      bytes += chunk.byteLength;
      if (bytes > maxBytes) throw new RequestBodyTooLargeError();
      controller.enqueue(chunk);
    },
  }));
  return new Response(body, { headers: request.headers });
}

export async function readBoundedText(request: Request, maxBytes = maxJsonBodyBytes) {
  return boundedBody(request, maxBytes).text();
}

export async function readBoundedFormData(request: Request, maxBytes = multipartLimit()) {
  return boundedBody(request, maxBytes).formData();
}

export function unsupportedContentType(request: Request, expected: "application/json" | "multipart/form-data") {
  const contentType = request.headers.get("content-type")?.split(";", 1)[0].trim().toLowerCase();
  return contentType !== expected;
}
