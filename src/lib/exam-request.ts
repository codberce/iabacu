import { NextRequest, NextResponse } from "next/server";
import { fullDocumentNavigation } from "@/lib/exam-navigation-response";
import { examQueryRedirect } from "@/lib/return-path";

export function publicExamResponse(request: NextRequest): Response | null {
  const destination = examQueryRedirect(new URL(request.url));
  if (destination) {
    // Fetch Metadata survives proxy normalization, unlike Flight headers.
    // Send no content or context to client fetches; the browser's subsequent
    // document request does the private fragment redirect.
    if (request.headers.get("sec-fetch-dest") === "empty") {
      return fullDocumentNavigation();
    }
    // Proxy normalization hides Flight headers. A route handler can see them
    // and preserve old in-app links as well as full document visits.
    const headers = new Headers(request.headers);
    headers.set("x-exam-navigation-destination", `${destination.pathname}${destination.hash}`);
    const response = NextResponse.rewrite(new URL("/document-context", request.url), { request: { headers } });
    response.headers.set("cache-control", "private, no-store");
    return response;
  }
  return null;
}
