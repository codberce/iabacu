import { NextRequest, NextResponse } from "next/server";
import { publicExamResponse } from "@/lib/exam-request";

export default function proxy(request: NextRequest) {
  return publicExamResponse(request) ?? NextResponse.next();
}

export const config = {
  matcher: [
    { source: "/exam/:id/:kind(barem)?", has: [{ type: "query", key: "from", value: ".*" }] },
    { source: "/exam/:id/:kind(barem)?", has: [{ type: "query", key: "learningWorkspace", value: ".*" }] },
    { source: "/exam/:id/:kind(barem)?", has: [{ type: "query", key: "learningActivity", value: ".*" }] },
  ],
};
