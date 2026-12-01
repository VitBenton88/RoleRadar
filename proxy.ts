import { NextResponse, type NextRequest } from "next/server";
import { blockedReason } from "@/lib/security";

/** Every request, pages and API alike: refuse other host names (DNS rebinding) and cross-site writes (CSRF). */
export function proxy(request: NextRequest) {
  const reason = blockedReason({
    method: request.method,
    host: request.headers.get("host"),
    origin: request.headers.get("origin"),
  });
  return reason ? new NextResponse(`Forbidden: ${reason}`, { status: 403 }) : NextResponse.next();
}
