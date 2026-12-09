# Security hardening

- [ ] Add compatible response security headers.
- [ ] Validate existing server inputs and enforce server-side roles/ownership.
- [ ] Upgrade new password hashes with legacy verification.
- [ ] Remove chart injection and sanitize server errors.
- [ ] Check CORS, connection dead code, and ignore environment files.
- [ ] Run targeted security tests and preview checks.
- [ ] Login rate limiting: blocked pending approval of shared storage or an ad-hoc alternative; no schema changes authorized.

# Neutral tooling migration

- [x] Replace the editor build preset with standard Vite, TanStack Start, React, Tailwind, and Nitro configuration.
- [x] Remove editor telemetry and visible branding without changing generic error handling.
- [x] Remove the editor build package and synchronize dependency locks.
- [x] Replace editor-specific repository documentation with neutral guidance.
- [x] Preserve Supabase authentication, security controls, secrets, routes, and application data.
- [x] Audit remaining references and run available validation without fixing unrelated baseline errors.
