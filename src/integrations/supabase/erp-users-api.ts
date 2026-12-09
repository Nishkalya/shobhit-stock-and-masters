// Client helper for the `erp-users` Supabase Edge Function (user directory, create/edit/lock,
// permissions). It runs with the service role key on Supabase, so the Worker holds no admin secret.

function getActiveSupabaseUrl(): string | undefined {
  const envVal =
    (import.meta.env["VITE_SUPABASE_URL"] as string | undefined) ||
    (typeof process !== "undefined"
      ? process.env["SUPABASE_URL"] || process.env["VITE_SUPABASE_URL"]
      : undefined);
  return envVal?.trim().replace(/\/+$/, "");
}

function getActiveSupabaseKey(): string | undefined {
  return (
    (import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] as string | undefined) ||
    (typeof process !== "undefined"
      ? process.env["SUPABASE_PUBLISHABLE_KEY"] || process.env["VITE_SUPABASE_PUBLISHABLE_KEY"]
      : undefined)
  )?.trim();
}

function functionsBase(): string {
  const url = getActiveSupabaseUrl();
  if (!url) throw new Error("Missing active Supabase URL in environment");
  return `${url}/functions/v1/erp-users`;
}

/** Login IDs are not emails; Supabase Auth gets a private, never-mailed address for each one. */
export function emailForUserId(userId: string): string {
  return `${userId.trim().toLowerCase().replace(/@/g, ".at.")}@login.example.com`;
}

/** fetch() against the erp-users function. `path` starts with "/" (e.g. "/users", "/me"). */
export function erpUsersFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  const key = getActiveSupabaseKey();
  if (key) headers.set("apikey", key);
  return fetch(`${functionsBase()}${path}`, { ...init, headers });
}
