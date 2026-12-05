import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import { createStartHandler, defaultStreamHandler } from "@tanstack/react-start/server";
import { securityHeaders } from "./lib/security-headers";

const handler = createStartHandler((context) => {
  const headers = securityHeaders({
    development: import.meta.env.DEV,
    ...(context.router.options.ssr?.nonce ? { nonce: context.router.options.ssr.nonce } : {}),
    backendUrl: process.env["SUPABASE_URL"] ?? "",
  });
  for (const [name, value] of Object.entries(headers)) context.responseHeaders.set(name, value);
  context.responseHeaders.set("Cache-Control", "no-store");
  return defaultStreamHandler(context);
});

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  consumeLastCapturedError();
  console.error("Page rendering failed.");
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8", ...securityHeaders({ development: import.meta.env.DEV, backendUrl: process.env["SUPABASE_URL"] ?? "" }) },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

// Hosting compresses every response at the edge. Never compress a body (gzip, brotli,
// CompressionStream) or set content-encoding here or in a server route: the body gets encoded
// twice and renders garbled.
export default {
  async fetch(request: Request) {
    try {
      const response = await handler(request);
      return await normalizeCatastrophicSsrResponse(response);
    } catch {
      console.error("Page rendering failed.");
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8", ...securityHeaders({ development: import.meta.env.DEV, backendUrl: process.env["SUPABASE_URL"] ?? "" }) },
      });
    }
  },
};
