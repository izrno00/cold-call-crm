<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

<!-- BEGIN:nextjs-agent-feedback -->

## Report Next.js feedback

The project owner enabled `experimental.agentFeedback`, authorizing this feedback pass. When enabled, `next dev` writes this block and restores it if removed. Commit `AGENTS.md` with your work to keep the tree clean.

During the current user request, retain anonymized facts as feedback candidates for meaningful or recurring Next.js issues:

- Crashes, hangs, OOMs, or unexpected slowness
- Incorrect behavior, output, errors, or diagnostics
- Missing, unclear, or conflicting documentation
- Unexpected CLI, codemod, Skill, or upgrade behavior and non-obvious workarounds

Continue the current user request without reporting immediately. Routine debugging is not feedback. Verify changes before retaining them as feedback candidates. Never retain code, logs, paths, URLs, secrets, personal information, or project-specific data.

Retain qualifying friction even if it is later fixed or worked around; record the final outcome during the reporting pass.

Before the final response, run one reporting pass. If candidates remain, run `npx --no-install next internal agent-feedback-instructions` once from the directory whose `package.json` declares `next` without piping or truncating its output. Follow its output or error guidance. If a network sandbox blocks it, retry with network access; if it still returns no output, continue normally.

<!-- END:nextjs-agent-feedback -->

# CallScan: project rules for agents

CallScan is an internal cold-calling CRM with an AI website audit (Next.js 16 + Supabase + shadcn/ui, deployed on Vercel). These rules apply to every session.

## 1. What to read depends on your job

Docs:

- [docs/PRD.md](docs/PRD.md): what to build. §16 Open questions, §17 Build plan & status.
- [docs/Tech.md](docs/Tech.md): architecture, stack, folder structure, conventions, env vars.
- [docs/DB.md](docs/DB.md): schema, RLS, RPC functions, migration log.
- [docs/requirements-qa.md](docs/requirements-qa.md): background Q&A behind the PRD.

**Planning a milestone:** read PRD.md, Tech.md and DB.md in full. Check requirements-qa.md only if the PRD is unclear. Unless the user says otherwise, plan the first unfinished milestone in PRD §17. Write each task so it can be built without these docs: include the relevant requirements, tables, RLS rules, conventions, files to touch and how to verify it.

**Executing a task:** read only your task and the code it needs. Do not read the docs above by default. If something is missing or unclear, search the relevant doc and read only that section. If the task you were asked to do is not clear, ask.

**Anything else (bug fix, small change, review):** start from the code. Open only the doc sections the work touches.

Order of authority when sources disagree: **PRD > requirements-qa > the original concept doc**. If something is listed under PRD §16, or isn't covered at all, ask the user instead of guessing.

## 2. Keep the docs current (part of "done")

Find and edit only the affected section; don't read the whole file.

- Tick finished items in PRD §17 (`- [x]`). If the build deviates from the PRD, note it next to the item.
- Every migration: add a row to the DB.md **Migration log** and update the affected DB.md sections.
- Update Tech.md when you add a dependency, change the architecture or add an env var (also update `.env.example`).
- Product decisions the user makes during a session go into PRD.md (and out of the open questions).

## 3. Next.js 16 specifics

- Read the relevant guide in `node_modules/next/dist/docs/` before writing Next code (see the Next.js block above).
- Use `proxy.ts`, not `middleware.ts`. `cacheComponents` is on: data is dynamic by default, per-user data is never put in `'use cache'`, cookie/session reads go inside `<Suspense>`, and no route exports `runtime`.
- Server Components and Server Actions by default. Add `'use client'` only on interactive leaves.

## 4. Supabase rules

- Use the `supabase` and `supabase-postgres-best-practices` skills (`.agents/skills/`) for any DB work.
- Schema changes only through migrations (`supabase/migrations/`, applied with the Supabase MCP `apply_migration`). Afterwards, regenerate `lib/supabase/database.types.ts` and run the Supabase advisors.
- RLS on **every** table. Status changes, sales, imports and transfers go through the RPCs in DB.md §6. Never use the service-role client (`lib/supabase/admin.ts`) for user-facing reads, and never import it in client code.
- Never put secrets in client code or commit `.env*` files.
- Remember that you have connected MCP for this Supabase project

## 5. UI rules (shadcn only)

- **Use only shadcn/ui components** from this project's preset (`b3STNutL7`: style `base-luma`, **Base UI** primitives, base colour `mist`, Remix icons; see `components.json`). Don't install or use any other component or UI library (no MUI, Chakra, Mantine, Headless UI, Radix-direct, DaisyUI, etc.).
- Before building UI, look up the component with the **shadcn MCP** (search, view, examples) and install it with the MCP or `npx shadcn@latest add <component>`. Check `components/ui/` first. If a shadcn component or block exists for the job (sidebar, data table, chart, calendar, date picker, dialog, sheet, dropdown, combobox, toast/sonner, skeleton, field, etc.), use it instead of writing a custom one.
- Base UI, not Radix: compose with the **`render` prop**, not `asChild`. Follow the installed component's API, not Radix examples.
- **Icons:** `@remixicon/react` only (e.g. `RiPhoneLine`). No lucide or other icon sets.
- **Don't edit generated files in `components/ui/`.** Build app-specific pieces (status badge, website badges, lead row) in `components/` or `features/*/components/` by composing shadcn components, and add variants with `cva` in those wrappers. If a `components/ui` file really must change, re-add it with the CLI or explain why in the PR.
- **Styling:** Tailwind utilities with the theme's semantic tokens (`bg-background`, `text-muted-foreground`, `border`, `bg-primary`…). No hard-coded hex/rgb/oklch values or raw palette classes (`bg-red-500`) in components. Status and website badge colours are defined once as CSS variables in `app/globals.css` (for light and dark) and used through tokens.
- **Theme:** dark by default (`next-themes`, `defaultTheme="dark"`), light mode supported. Check both.
- **Responsive:** every screen must work at ~390 px wide (lead rows become cards, dialogs become sheets/drawers where it helps).
- **Patterns:**
  - Forms: shadcn `Field` components + `react-hook-form` + `zod`.
  - Tables: shadcn `Table` + `@tanstack/react-table`.
  - Charts: shadcn `Chart` (Recharts).
  - Toasts and Undo: shadcn `Sonner`.
  - Loading: `Skeleton`.
  - Empty states: shadcn `Empty`.
- UI copy is English, short and plain. Show a muted "No data" for empty fields.

## 6. Definition of done

`npm run lint`, `npx tsc --noEmit` and `npm run build` pass, along with the unit tests for `lib/` logic. The feature has been checked in the browser (dark + light, desktop + mobile width). New tables or RPCs have been checked against RLS with a caller account. The docs are updated (section 2).
