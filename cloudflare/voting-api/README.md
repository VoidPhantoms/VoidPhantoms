# VoidPhantoms Voting API

This Worker is the server-side authority for community polls, vote counts and administrator access. The GitHub Pages client never contains the administrator code.

## Security model

- The access code is stored only as the Cloudflare Worker secret `ADMIN_CODE`. It is never committed to GitHub or compared in browser JavaScript.
- Admin login attempts are rate-limited per client IP (five attempts per 15-minute window, followed by a 30-minute lock).
- Successful login returns a cryptographically random bearer token. Only its SHA-256 hash is stored in D1.
- The voting page keeps that token in JavaScript memory only. It is not written to localStorage, sessionStorage, cookies or URLs. Reloading the page or ending the session requires the code again.
- Admin sessions expire after 20 minutes of inactivity or two hours absolute. The End session action revokes the server-side session immediately.
- CORS is restricted to the VoidPhantoms GitHub Pages origin.
- Poll creation and status changes require a valid admin session on the Worker.
- Votes are inserted under a unique (poll, browser-token-hash) constraint. The insert and count updates run in one D1 batch.
- Public browser voter keys are random and stored locally to prevent accidental duplicate submissions from the same browser profile. This is a lightweight community poll, not an identity-verified or legally binding election; a person can reset browser storage or use another device.

A shared access code cannot provide an absolute guarantee if it is shared or exposed. Keep it private and rotate it in Cloudflare if needed.

## Cloudflare setup

1. Create a D1 database named `voidphantoms-voting` in Cloudflare, or run `npx wrangler d1 create voidphantoms-voting`.
2. Copy its database ID into `database_id` in this folder's `wrangler.toml`.
3. From this folder, apply the schema: `npx wrangler d1 migrations apply voidphantoms-voting --remote`.
4. Add secrets using the prompts: `npx wrangler secret put ADMIN_CODE` and `npx wrangler secret put SESSION_SECRET`.
5. Deploy: `npx wrangler deploy`.
6. Set the `data-api-endpoint` attribute on `games/voting/index.html` to your exact Worker URL if your Workers subdomain differs.

For `SESSION_SECRET`, use a separate random value of at least 32 bytes. Never reuse the admin access code for it. Do not store either secret in GitHub source files, workflow logs or screenshots.

## Local development

Create a local-only `.dev.vars` file (gitignored) with `ADMIN_CODE` and `SESSION_SECRET`, then run `npx wrangler dev`. Apply the migration locally with `npx wrangler d1 migrations apply voidphantoms-voting --local`.

## API

- `GET /api/v1/health`
- `GET /api/v1/polls`
- `POST /api/v1/votes`
- `POST /api/v1/admin/login`
- `POST /api/v1/admin/logout`
- `GET /api/v1/admin/polls`
- `POST /api/v1/admin/polls`
- `PATCH /api/v1/admin/polls/:id/status`

Admin endpoints other than login/logout require `Authorization: Bearer <token>`. Public vote requests use the opaque `X-Voter-Key` browser token. Never put the admin token in a URL or browser storage.
