# Aether OS — Architectural & Engineering Rules

You are building **Aether OS**, a local-first, dark-mode-default personal productivity OS uniting five lenses (**Shelf**, **Vault**, **Studio**, **People**, **Cockpit**) over a single polymorphic Object Graph.

## 1. Local-First Data Invariants
- **Zero Network Calls in UI Components:** React components and hooks inside `src/lenses/` and `src/design/` must NEVER call `fetch()`, `supabase.from()`, or external REST APIs directly.
- **Single Source of Truth:** All UI reads and writes must flow through the local SQLite WASM (OPFS) database layer via reactive hooks in `src/core/db/` (`useObjects`, `useObjectById`, `useEdges`, `useObjectMutations`).
- **Optimistic & Offline-Safe:** Every mutation must write to local SQLite immediately (under 16ms) with client-generated UUIDv7/UUIDv4 IDs and ISO timestamps, queuing background sync automatically.
- **Graceful Local-Only Fallback:** If `VITE_SUPABASE_URL` or `VITE_POWERSYNC_URL` are unset, the local SQLite/OPFS engine must still initialize and persist data locally without throwing runtime errors.

## 2. Polymorphic Schema Discipline
- Do NOT create separate tables for notes, bookmarks, tasks, or contacts.
- All entities live in `objects` (`type`: `'note' | 'bookmark' | 'person' | 'task' | 'shelf_item' | 'canvas'`).
- All relationships and spatial coordinates live in `edges` (`relation_type`: `'mentions' | 'canvas_node' | 'highlight_of' | 'scheduled_for'`).
- Every `objects.properties` and `edges.metadata` JSON payload must be parsed and validated using the shared Zod schemas in `packages/shared/src/schemas.ts`.

## 3. Notion-Faithful Visual System & 60–120 FPS Motion Rules
- **Theme Support:** Support both **Notion Dark** (default) and **Notion Light** (`data-theme="dark" | "light"`, toggled via `Cmd+Shift+L` or Sidebar Settings).
- **Notion Dark Tokens (`#191919` Warm Charcoal):**
  - Main canvas background: `#191919`
  - Left sidebar & secondary chrome: `#202020`
  - Elevated popovers, slash menus & modals: `#252525`
  - Interactive row hover: `#2C2C2C` (`rgba(255, 255, 255, 0.055)`)
  - Active/selected row: `#313131` (`rgba(255, 255, 255, 0.08)`)
  - Hairline borders & dividers: `#2F2F2F` (`1px solid rgba(255, 255, 255, 0.09)`)
  - Primary ink text: `#E3E3E2` (`rgba(255, 255, 255, 0.81)` — never harsh `#FFFFFF`)
  - Secondary metadata text: `#9B9B9B` (`rgba(255, 255, 255, 0.443)`)
  - Muted / placeholder text: `#5A5A5A` (`rgba(255, 255, 255, 0.282)`)
  - Primary Accent (Notion Blue): `#2383E2` (hover `#0077D4`, soft tint `rgba(35, 131, 226, 0.16)`)
  - Semantic Tag Pills: Green `#243D30` / `#4DAB9A`, Amber `#564328` / `#FFA344`, Rose `#4E2C3C` / `#E255A1`, Purple `#3B2C4A` / `#9A6DD7`
- **Notion Light Tokens (`#FFFFFF` & `#F7F7F5` Warm Paper):**
  - Main canvas: `#FFFFFF` | Sidebar: `#F7F7F5` | Popovers: `#FFFFFF`
  - Hover: `#EFEFEE` | Active: `#E8E8E6` | Hairline border: `#E9E9E7`
  - Primary ink: `#37352F` | Secondary: `#787774` | Muted: `#B4B4B0` | Accent: `#2383E2`
- **Notion Typography Scale:**
  - Three selectable page/workspace font families:
    - `sans`: `ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI Variable Display", "Segoe UI", Helvetica, Arial, sans-serif`
    - `serif`: `"Lyon-Text", Georgia, "Times New Roman", serif`
    - `mono`: `"iawriter-mono", "JetBrains Mono", Menlo, Monaco, Consolas, monospace`
  - Page `<h1>`: `40px` (`font-weight: 700`, `line-height: 1.2`, `letter-spacing: -0.02em`)
  - Body text: `16px` (`line-height: 1.5`), centered `max-w-[708px]` standard width or `max-w-full px-16` when `fullWidth` is toggled.
- **Elevation & GPU Motion:**
  - Use Notion’s crisp multi-layer popover shadow (`0 0 0 1px rgba(15, 15, 15, 0.1), 0 3px 6px rgba(15, 15, 15, 0.2), 0 9px 24px rgba(15, 15, 15, 0.4)`) with solid `#252525` / `#FFFFFF` surfaces and **zero `backdrop-filter: blur(...)`**.
  - Animate ONLY `transform` and `opacity` using fast Notion-grade transitions (`duration: 0.14s` ease-out for menus, `{ type: "spring", stiffness: 420, damping: 34 }` for layout morphs).

## 4. Code Hygiene & Verification Protocol
- Strict TypeScript (`"strict": true`, zero `any` types).
- Keep files modular and focused; colocate lens-specific components under `src/lenses/<lens>/`.
- Before finishing any task, run `npm run typecheck` and `npm run build` and resolve all
