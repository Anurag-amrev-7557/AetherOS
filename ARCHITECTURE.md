# Architecture

## Module Boundaries

- `apps/web/src/core` contains reusable infrastructure and domain services.
- `apps/web/src/lenses` contains feature-specific UI and orchestration.
- `apps/web/src/design` contains visual primitives and theme infrastructure.
- `packages/shared` contains schemas and types shared across workspaces.
- `apps/worker/src/routes` exposes HTTP endpoints only.
- `apps/worker/src/services` owns external integrations and worker business logic.
- `apps/worker/src/middleware` owns reusable request authentication.

## Dependency Direction

- Lenses may import `core`, `design`, `shared`, and sibling lenses only through public exports.
- Core modules must not import lenses or UI components.
- Worker routes must call services or middleware, not directly implement integration logic.
- Shared packages must not depend on application workspaces.

## Database Module Policy

- `core/db/context.ts` exposes the database context hook.
- `objectHooks.ts`, `edgeHooks.ts`, and `timeBlockHooks.ts` own reactive queries and mutations.
- `mutations.ts` owns object and edge writes.
- `hydration.ts` owns row-to-domain conversion.
- `schema.ts` owns PowerSync table definitions.
- `hooks.ts` is retained only as a compatibility barrel.
- Signed-in accounts use separate OPFS database files, blob directories, Yjs stores/tab channels, and R2 upload/delete queues; the legacy local database and stores remain the local-only workspace and are not copied automatically.
- All local SQL reads are scoped by the active workspace owner because the legacy database may contain rows from earlier signed-in sessions.
- The PowerSync replication role is created without a password by migrations; provision its credential through deployment secrets, never a committed SQL literal.

## Modularity Validation

Run `npm run check:architecture` before submitting structural changes. The check reports large source files and rejects core-to-lens dependencies.
