const databaseOrigin = "https://rvhxxshrkhmbfauzqrmt.supabase.co";
const databaseSocket = "wss://rvhxxshrkhmbfauzqrmt.supabase.co";

export function securityHeaders(options: {
  development: boolean;
  nonce?: string;
  backendUrl?: string;
}): Record<string, string> {
  // Keep the managed connection reachable without modifying its settings.
  const connections = new Set(["'self'", databaseOrigin, databaseSocket]);
  if (options.backendUrl) {
    try {
      const url = new URL(options.backendUrl);
      if (url.protocol === "https:") {
        connections.add(url.origin);
        connections.add(url.origin.replace(/^https:/, "wss:"));
      }
    } catch {
      /* Invalid configuration is not added to the policy. */
    }
  }
  if (options.development) {
    connections.add("ws://localhost:8080");
    connections.add("http://localhost:8080");
  }
  const script = options.development
    ? "'unsafe-inline'"
    : options.nonce
      ? `'nonce-${options.nonce}'`
      : "";
  const policy = [
    "default-src 'self'",
    `script-src 'self' ${script}`.trim(),
    // Existing charts, Radix and SSR use style attributes; fonts are already in use.
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: blob:",
    `connect-src ${[...connections].join(" ")}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'self' https://lovable.dev https://*.lovable.dev https://*.lovable.app",
  ].join("; ");
  return {
    "Content-Security-Policy": policy,
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    // Modern browsers prioritize CSP frame-ancestors, allowing the editor preview.
    "X-Frame-Options": "SAMEORIGIN",
  };
}
