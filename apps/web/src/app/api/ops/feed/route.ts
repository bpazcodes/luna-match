/**
 * Proxies the API's server-sent events to the browser, adding the ops passcode from the
 * httpOnly cookie. Browsers' EventSource can't send headers, and this keeps the passcode
 * off the client entirely.
 */
import { API_URL } from "@/lib/api";
import { opsPasscode } from "@/lib/ops";

export async function GET(request: Request) {
  const passcode = await opsPasscode();
  if (!passcode) return new Response("Sign in first", { status: 401 });

  const upstream = await fetch(`${API_URL}/ops/feed/stream`, {
    headers: { "x-ops-passcode": passcode },
    signal: request.signal,
    cache: "no-store",
  }).catch(() => null);
  if (!upstream?.ok || !upstream.body) {
    return new Response("Feed unavailable", { status: upstream?.status ?? 502 });
  }

  return new Response(upstream.body, {
    headers: {
      "content-type": "text/event-stream",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
    },
  });
}
