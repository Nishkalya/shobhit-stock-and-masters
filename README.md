# Shobhit Stock And Masters

An ERP application for SHOBHIT SALES AGENCIES, built with TanStack Start, React, Tailwind CSS, and Nitro. It uses Supabase for application data and authentication and builds as a Cloudflare Worker with static client assets.

## Local development

### Prerequisites

- A current Node.js LTS release
- [Bun](https://bun.sh/) for dependency installation and project scripts
- A configured Supabase project and its public environment settings

Install dependencies and start the development server:

```sh
bun install
bun run dev
```

The development server listens on port `8080`.

## Environment configuration

Copy `.env.example` to `.env` and provide the values for your Supabase project. Environment files and secret values must not be committed. Public browser settings use the `VITE_` prefix; server-only credentials must never use that prefix or appear in client code.

## Available commands

```sh
bun run dev       # Start the development server
bun run lint      # Run ESLint
bun run test      # Run Vitest and standalone utility tests
bun run build     # Build the client and Cloudflare Worker
bun run preview   # Preview the production build
```

## Project structure

- `src/routes/` — TanStack Router routes and document metadata
- `src/components/` — ERP screens and shared UI components
- `src/lib/` — shared application and server utilities
- `src/integrations/supabase/` — Supabase clients and authentication integration
- `src/styles.css` — Tailwind CSS and design tokens

## Deployment

`bun run build` uses Nitro's `cloudflare-module` preset. Deployable output is written to `dist/`, with the Worker in `dist/server/` and public assets in `dist/client/`. Preserve the existing server entry, security middleware, authentication middleware, and environment bindings when deploying.

## Change guidelines

Keep changes scoped, preserve existing ERP workflows and access controls, and run lint, tests, and a production build before submitting changes. Do not commit secrets or edit generated files unless their owning generation workflow explicitly supports it.
