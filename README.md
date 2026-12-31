# factory-sandbox

A small single-user ticket tracker: projects with keys, `KEY-N` tickets on a board, priority and file attachments. It is the target repo for factory e2e runs.

The words used for projects, tickets, statuses and priorities are in [CONTEXT.md](CONTEXT.md).

## Stack

TypeScript, Hono with server-rendered JSX, `node:sqlite`, uploads on disk, pnpm, Vitest. No auth, so it listens on loopback only.

## Commands

- `pnpm install`
- `pnpm dev`: serves http://127.0.0.1:3000 (`PORT`, `DATA_DIR` default `data`)
- `pnpm lint`: type check
- `pnpm test`

## Conventions

- HTML comes from JSX, so user text is escaped.
- Forms are plain HTML posts, followed by a redirect. No client-side framework.
- Tables are declared in `src/db.ts`.
- Tests go through `app.request()` with an in-memory database.
- Form posts are accepted only from the app's own origin, so a test that posts must send an `Origin` header.
- A file name sent by a client is never used as a path on disk.
