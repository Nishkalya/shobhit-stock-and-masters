// Client helper for the `erp-users` Supabase Edge Function (user directory, create/edit/lock,
// permissions). It runs with the service role key on Supabase, so the Worker holds no admin secret.

function functionsBase(): string {
  const url = (import.meta.env["VITE_SUPABASE_URL"] as string | undefined)?.replace(/\/+$/, "");
  if (!url) throw new Error("Missing VITE_SUPABASE_URL");
  return `${url}/functions/v1/erp-users`;
}

/** Login IDs are not emails; Supabase Auth gets a private, never-mailed address for each one. */
export function emailForUserId(userId: string): string {
  return `${userId.trim().toLowerCase().replace(/@/g, ".at.")}@login.example.com`;
}

/** fetch() against the erp-users function. `path` starts with "/" (e.g. "/users", "/me"). */
export function erpUsersFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  const key = import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"] as string | undefined;
  if (key) headers.set("apikey", key);
  return fetch(`${functionsBase()}${path}`, { ...init, headers });
}
