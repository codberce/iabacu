import { afterEach, describe, expect, it, vi } from "vitest";
import {
  methodNotAllowed,
  readBoundedFormData,
  readBoundedText,
  requestBodyTooLarge,
  RequestBodyTooLargeError,
  unsupportedContentType,
  VERCEL_SAFE_MULTIPART_BYTES,
} from "./api-safety";

const url = "https://iabacu.ro/api/test";

function streamRequest(body: ReadableStream<Uint8Array>, headers?: HeadersInit) {
  return new Request(url, { method: "POST", body, headers, duplex: "half" } as RequestInit);
}

describe("API safety", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("rejects unsupported content types", () => {
    expect(unsupportedContentType(new Request("https://iabacu.ro/api/test"), "application/json")).toBe(true);
    expect(unsupportedContentType(new Request("https://iabacu.ro/api/test", {
      headers: { "content-type": "application/json; charset=utf-8" },
    }), "application/json")).toBe(false);
    expect(unsupportedContentType(new Request(url, {
      headers: { "content-type": "application/jsonp" },
    }), "application/json")).toBe(true);
  });

  it("counts bytes before decoding multi-byte characters across chunk boundaries", async () => {
    const bytes = new TextEncoder().encode("șț");
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(bytes.slice(0, 1));
        controller.enqueue(bytes.slice(1));
        controller.close();
      },
    });
    await expect(readBoundedText(streamRequest(stream), 4)).resolves.toBe("șț");
    await expect(readBoundedText(new Request(url, { method: "POST", body: "șț" }), 3))
      .rejects.toBeInstanceOf(RequestBodyTooLargeError);
  });

  it.each([undefined, "1"])("cancels a stream exceeding its byte budget with length %s", async (length) => {
    const cancel = vi.fn();
    const stream = new ReadableStream({
      pull(controller) {
        controller.enqueue(new Uint8Array(2));
      },
      cancel,
    });
    const request = streamRequest(stream, length ? { "content-length": length } : undefined);
    await expect(readBoundedText(request, 3)).rejects.toMatchObject({ status: 413 });
    expect(cancel).toHaveBeenCalledOnce();
  });

  it.each(["5", "-1", "3.5", "1e0", "bogus"])("rejects oversized or malformed declared lengths (%s)", async (value) => {
    const cancel = vi.fn();
    const stream = new ReadableStream<Uint8Array>({ cancel });
    const request = streamRequest(stream, { "content-length": value });
    await expect(readBoundedText(request, 4)).rejects.toBeInstanceOf(RequestBodyTooLargeError);
    expect(cancel).toHaveBeenCalledOnce();
  });

  it("distinguishes empty bodies, invalid limits and transport failures", async () => {
    await expect(readBoundedText(new Request(url), 0)).resolves.toBe("");
    await expect(readBoundedText(new Request(url), NaN)).rejects.toThrow(RangeError);
    const failed = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.error(new Error("disconnected"));
      },
    });
    await expect(readBoundedText(streamRequest(failed))).rejects.toThrow("disconnected");
  });

  it("checks multipart boundaries and field headers as well as payload bytes", async () => {
    const body = '--abc\r\nContent-Disposition: form-data; name="note"\r\n\r\nBun\r\n--abc--\r\n';
    const form = () => new Request(url, {
      method: "POST",
      headers: { "content-type": "multipart/form-data; boundary=abc", "content-length": "3" },
      body,
    });
    expect((await readBoundedFormData(form(), body.length)).get("note")).toBe("Bun");
    await expect(readBoundedFormData(form(), body.length - 1)).rejects.toMatchObject({ status: 413 });
  });

  it("uses the hosted multipart limit on Vercel and preserves self-hosted upload sizes", async () => {
    const request = new Request(url, {
      headers: { "content-length": String(VERCEL_SAFE_MULTIPART_BYTES + 1) },
    });
    vi.stubEnv("VERCEL", "1");
    expect(requestBodyTooLarge(request, "multipart")).toBe(true);
    await expect(readBoundedFormData(request)).rejects.toMatchObject({ status: 413 });
    vi.stubEnv("VERCEL", undefined);
    expect(requestBodyTooLarge(request, "multipart")).toBe(false);
  });

  it("rejects bodies above fixed route limits", () => {
    expect(requestBodyTooLarge(new Request("https://iabacu.ro/api/test", {
      headers: { "content-length": String(256 * 1024 + 1) },
    }), "json")).toBe(true);
    expect(requestBodyTooLarge(new Request("https://iabacu.ro/api/test", {
      headers: { "content-length": String(256 * 1024) },
    }), "json")).toBe(false);
  });

  it("returns an explicit Allow header", async () => {
    const response = methodNotAllowed(["POST"]);
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("POST");
    await expect(response.json()).resolves.toEqual({ error: "Metodă nepermisă." });
  });
});
