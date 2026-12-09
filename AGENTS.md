# Repository Guidance

## Stack and commands

- This is a TanStack Start and React application built with Vite, Tailwind CSS, and Nitro's Cloudflare Worker preset.
- Use Bun for dependency and script management: `bun install`, `bun run dev`, `bun run lint`, `bun run test`, and `bun run build`.
- Keep the existing `@/` alias for `src/` imports and the custom server entry in `src/server.ts`.

## Application safety

- Preserve existing ERP routes, components, styling, and workflows unless a request explicitly changes them.
- Keep Supabase authentication, route authorization, CSRF protection, security headers, and server-side permission checks intact.
- Never expose service-role credentials, session tokens, password hashes, or other secrets to browser code or logs.
- Store secrets in environment configuration and never commit their values.
- Do not edit generated files directly; use their established generation workflow.
- Make database changes only through reviewed migrations, and do not modify or reset application data during tooling work.

## Validation

- Run the relevant lint checks and tests for each change.
- Verify the production Cloudflare build after changing build configuration.
- Fix regressions caused by the current change without rewriting unrelated modules.
