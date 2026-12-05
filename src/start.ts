import { createStart, createCsrfMiddleware, createMiddleware } from "@tanstack/react-start";

import { renderErrorPage } from "./lib/error-page";
import { attachSupabaseAuth } from "@/integrations/supabase/auth-attacher";
import { securityHeaders } from "./lib/security-headers";
import { safeServerError } from "./lib/safe-server-error";

const safeFunctionErrors = createMiddleware({ type: "function" }).server(async ({ next }) => {
  try {
    return await next();
  } catch {
    // Never serialize SQL messages, tokens, original causes or server stack traces.
    throw safeServerError();
  }
});

const securityMiddleware = createMiddleware().server(async ({ next }) => {
  const result = await next();
  const response = new Response(result.response.body, result.response);
  const headers = securityHeaders({
    development: import.meta.env.DEV,
    backendUrl: process.env["SUPABASE_URL"] ?? "",
  });
  for (const [name, value] of Object.entries(headers)) {
    if (name !== "Content-Security-Policy" || !response.headers.has(name)) response.headers.set(name, value);
  }
  return { ...result, response };
});

const errorMiddleware = createMiddleware().server(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    if (error != null && typeof error === "object" && "statusCode" in error) {
      throw error;
    }
    console.error("Request failed.");
    return new Response(renderErrorPage(), {
      status: 500,
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
});

// Start installs this automatically when src/start.ts is absent; defining the
// file opts out, so re-add it explicitly to keep server functions protected
// from cross-site requests.
const csrfMiddleware = createCsrfMiddleware({
  filter: (ctx) => ctx.handlerType === "serverFn",
});

// requestMiddleware runs on every request; functionMiddleware only on server functions, where
// client sendContext is unvalidated input. Append to these arrays, never replace them.
// Enabling Lovable Cloud adds functionMiddleware: [attachSupabaseAuth], the bearer token that
// requireSupabaseAuth server functions need. Add it by hand only if Lovable Cloud or a
// user-managed Supabase project is connected, no middleware here sets Authorization, and the
// project did not intentionally replace it.
export const startInstance = createStart(() => ({
  functionMiddleware: [attachSupabaseAuth, safeFunctionErrors],
  requestMiddleware: [securityMiddleware, errorMiddleware, csrfMiddleware],
}));
