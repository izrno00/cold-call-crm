# M6: Sending leads — implementation plan (2 tasks, one agent each)

## Status

Run in order, 1 → 2, one agent session each. Each starts when the owner says so.

- [x] **Task 1:** Send a whole list, selected leads or one lead, with a note
- [x] **Task 2:** Pending transfers: accept, decline, cancel; "Sent by" label; milestone check

### Deviations from the plan
_(each task adds its own here)_

**Task 1**
- `listLists` and `getList` take the user's id and return `sending: { to } | null` instead of `sendingTo`, so "being sent" and "the receiver's name" can't be confused.
- The import page leaves out lists that are being sent. The plan only disabled the Import buttons.
- **Add lead** stays enabled on a list that is being sent. The new lead isn't part of the transfer, so the list stays with the sender after accepting (the case in task 2's script, "one that got a new lead meanwhile").
- The preview counts every open follow-up as "Demo sent", also after a No answer (as `deactivation_preview` does), while `status_counts` counts real statuses. So the dialog can say "3 Demo sent" and the receiver's card "2 Demo sent".
- The refused delete of a locked lead was checked by the RLS script, not by pressing Delete in the browser.
- **For task 2:** if the sender deletes the list in a second tab at the moment of sending, the delete can take just-locked leads with it, and a pending transfer is left with fewer leads or none. `respond_transfer` must handle a transfer whose leads are gone.
- **For task 2:** the browser checks sent all the admin's free test leads to `test.invite` (5 transfers wait in that direction). Ask the owner to run `m6_seed.sql` again for a fresh start.

**Task 2**
- `respond_transfer` returns `{ list_id, lead_count }` instead of only the list id, so the toast shows what really moved.
- If the sender deleted the list while sending it, so no leads are left, accepting closes the transfer as cancelled and says so.
- `sending` (from `listLists` and `getList`) is now `{ transferId, to, leadCount } | null`; the Cancel button on the list's own page needs the id.
- The button that opens the accept dialog reads "Accept…", the one that accepts at once "Accept". The dialog leaves out lists that are being sent: they would take the leads, but may be gone a moment later.
- The sender's note is cut to two lines on the Leads page. The list's own page and the waiting card show all of it.
- Lists the admin takes over with Deactivate keep "Sent by", so a list the admin once sent can say "Sent by [the admin]" in their own lists. Rare and true, so it was left alone.
- Undo doesn't ask who owns the lead now. A sender could still undo their own call within its 15 seconds if the lead was sent and accepted in that time. It only takes back that call, so it was left alone.
- Milestone check (2026-12-14, production build): all 7 points passed. `test.invite` was still signed in at `127.0.0.1`, so the owner didn't have to sign in. The scripts of point 7 that task 2 didn't touch were run again on a local database with the same migrations, not on the real one; they passed there in task 1.

## Context

The admin imports lists and wants to hand them to callers, and callers want to pass on leads they can't call. Nothing can do that yet: a lead stays with whoever imported it. M6 lets a user send leads to another user, who accepts or declines them.

M2–M5 prepared for this: `leads.pending_transfer_id`, `lists.sent_by` / `note` / `transfer_id`, the `transfer_status` enum and the list source `transfer` exist. RLS and the existing RPCs already refuse to change a lead with `pending_transfer_id` set. The Lists page already shows "Sent by". The `transfers` table doesn't exist yet. The database has no locked leads and no test data (checked 2026-12-13).

### Owner decisions (M6 Q&A, 2026-12-13)
1. **Sold leads can't be sent.** They are left out, and the dialog says so ("3 sold leads stay with you").
2. **Open deals** (Demo awaiting, Demo sent, Pending payment) can be sent, **with a warning** that shows the counts and who gets the commission.
3. **Anyone can send to any active user**, picked from a searchable list of usernames. There is no admin page of all transfers.
4. **The admin's lists must be accepted too**, like anyone else's.
5. **No time limit.** The sender can cancel at any moment. Waiting leads stay in the sender's reminders and the admin's queue, marked "Sending to [username]". The send dialog warns about callbacks and follow-ups due today or overdue.
6. **Before accepting**, the receiver sees the sender, list name, note, number of leads and a count per status. No company names or phone numbers.
7. **Where accepted leads go:** a whole list always becomes a new list. For selected leads or one lead, the receiver picks **New list** (default) or one of their own lists. Leads added to an existing list get no "Sent by" label or note.
8. **The sender's old list:** after a whole-list send, it is deleted if it's now empty, and its import history (skipped rows) moves to the receiver. After sending selected leads, the list and its import history stay, even if the list is empty.
9. **Everything stays as it was:** status, notes, call count, last outcome, callback, follow-up. Past calls count only for the sender.
10. **Notifications wait for M7.** So M6 has no sidebar count and no list of answered transfers. The receiver finds the transfer at the top of the Leads page. A sender sees a declined transfer only by its leads being unlocked.

Also agreed: accepting is final (the receiver can send the leads back); a follow-up keeps its **day** if the timezones differ; deactivating a user cancels their waiting transfers; audits move with the leads in M8.

### Technical choices for both tasks
- **No `transfer_items` table** (DB.md §2.10 planned one). While a transfer waits, `leads.pending_transfer_id` says which leads are in it, and nothing needs that list afterwards. `result_list_id` is dropped too, since `lists.transfer_id` gives the same answer.
- **Locked leads can't change**, so the counts are stored on the transfer when it is sent (`lead_count`, `status_counts`). The receiver reads only that row; the RLS on `leads` stays as it is.
- **Whole list** = `source_list_id` is set. Null = selected leads or one lead.
- **Leads that can't go are left out, not refused:** sold ones and ones already in a transfer. Only an empty result is an error.
- **Lock order in every function:** profiles → transfer → lists (by id) → leads (by id). It fits `deactivate_user` and `merge_lists`, so they can't deadlock.
- Error codes as before: `42501` not allowed, `P0002` not found, `55000` the state refuses, `22023` bad value. All writes go through RPCs.

### File map
```
supabase/migrations/20261214100000_transfers.sql           T1
supabase/migrations/20261214110000_respond_transfer.sql    T2   (adjust the dates if needed)
supabase/tests/  m6_seed, m6_seed_cleanup, m6_task1_transfers_rls (T1), m6_task2_respond_rls (T2)
features/transfers/  actions.ts, queries.ts, schemas.ts    T1, T2
features/transfers/components/  send-leads-dialog (T1); transfers-section, incoming-transfer, outgoing-transfer, accept-dialog (T2)
features/leads/components/lead-sending.tsx                 T1
lib/transfers/summary.ts + test                            T1, T2
```

---

## Rules for both tasks (each agent reads this first)

- Read [AGENTS.md](../AGENTS.md), PRD §2, §5, §7.1, §7.3, §8, DB.md §2.3–2.5, §2.10, §4, §6, Tech.md §2–3, and the Deviations. Read the Next guides for what you touch in `node_modules/next/dist/docs/app/` (e.g. `guides/server-actions.md`, `guides/preserving-ui-state.md`).
- **Only your own task.** Never commit, push or create branches.
- **Migrations:** load the `supabase` and `supabase-postgres-best-practices` skills. Every function: `security definer` unless stated, `search_path = ''`, checks for an active user, `execute` revoked from `public, anon` and granted to `authenticated`. End the file with its `schema_migrations` insert (as in `20261213140000_deactivate_user.sql`). **Ask the owner to run it in the SQL editor and wait**; don't try the MCP apply. Then regenerate `lib/supabase/database.types.ts`, run the advisors (lint 0029 is expected for new definer functions), and update DB.md and its Migration log.
- **RLS script** in the format of `supabase/tests/m5_task8_deactivate_rls.sql` (fake users, never commits, PASS/FAIL lines). The owner runs it.
- **No writes through MCP.** Read-only queries are fine.
- **UI:** shadcn only, Base UI `render` prop, Remix icons, semantic tokens. Pop-ups use `components/responsive-dialog.tsx`; dialog state uses `hooks/use-transient-open.ts`. Forms: react-hook-form + zod + `Field`.
- **Server Actions:** `getCurrentUser()`, zod, return `ActionResult`, `refresh()` after a change. Pure logic goes in `lib/` with Vitest tests.
- **Filter by owner or by `from_user` / `to_user` in every query.** The admin's RLS returns more rows than their own.
- **Done means:** `npm run lint`, `npx tsc --noEmit`, `npm test` and `npm run build` pass (run from `C:\Users\…`, capital C, or Vitest fails); checked in the browser in dark and light, desktop and 390 px; docs updated; status ticked here and in PRD §17.
- The caller account is `test.invite`. Prove caller rules with the RLS script. Ask the owner to sign in **once at most, in task 2**, with all checks together.

---

## Task 1: Send a list, selected leads or one lead

**Goal:** a user sends leads with an optional note. The leads lock and show "Sending to [username]" everywhere.

### Migration `20261214100000_transfers.sql`
**Table `transfers`:** `id`, `from_user` and `to_user` (→ profiles, cascade, must differ), `status` (default `pending`), `note` (at most 1,000 characters), `list_name` (1–100), `source_list_id` (→ lists, set null), `lead_count` (> 0), `status_counts jsonb`, `created_at`, `responded_at`.
- Indexes: `(to_user)` and `(from_user)` where pending, plus `(source_list_id)`.
- Foreign keys left open since M2, both `on delete set null`: `leads.pending_transfer_id` and `lists.transfer_id`, each with a partial index where not null.
- RLS on, `select` grant only, nothing for `anon`. One select policy: `from_user` or `to_user` is me; or I'm the admin and can see a lead that is in it (`exists … leads.pending_transfer_id = transfers.id`). The last part lets the queue show "Sending to ana" on a caller's lead, without showing the admin other transfers.

| Function | Rules |
| --- | --- |
| `send_preview(p_lead_ids uuid[], p_list_id uuid) → jsonb` | `stable security invoker`, filtered by `owner_id = auth.uid()`. Returns `sendable`, `sold`, `sending` (already in a transfer), and among the sendable ones `demo_awaiting`, `demo_sent` (every open follow-up, as in `deactivation_preview`), `pending_payment` and `due` (a callback or follow-up due today or overdue, in the sender's timezone). |
| `send_leads(p_to_user uuid, p_lead_ids uuid[], p_list_id uuid, p_note text) → jsonb` | Exactly one of ids (1–2,000) or list (`22023`). Receiver: active, has a username, not me (`P0002` / `22023`). Locks both profiles `for share` in id order, so a deactivation can't slip in between; then the lists, then the leads. Takes only my leads that aren't sold or locked; none left → `55000`. `list_name` = the list's name, or "Leads from [my username]". Inserts the transfer with its counts and locks the leads. Returns `{ transfer_id, lead_count }`. Leave a comment where M7 adds the notification. |
| `cancel_transfer(p_transfer_id uuid)` | The sender only (else `P0002`), only while pending (else `55000`). The button comes in task 2. |
| `release_transfer(p_transfer_id uuid, p_status transfer_status)` | Internal, no API role. Unlocks the leads, sets the status and `responded_at`. Used by cancel, decline and deactivation. |
| `deactivate_user` (replaced, same signature and grants) | At the `M6:` comment: release every pending transfer to or from the user as `cancelled`, before their lists are locked. The rest is unchanged. |

**Right after the migration**, open a list, the dashboard and the queue: the new foreign keys add relationships for PostgREST, and the existing embeds (`lists(name)`, `owner:profiles!…`) must still work.

### Tests and test data
- `m6_task1_transfers_rls.sql`:
  - whole list, selected and single sends; sold and locked leads left out; other people's ids ignored, also when the **admin** sends them
  - refused: sending to myself, to an inactive or not onboarded user, with no sendable lead, with a note that is too long
  - the receiver reads the transfer but none of its leads; a third user reads nothing; the admin reads a caller's transfer only if it has a lead they may see
  - locked leads refuse status, edit, delete, merge and import; cancel unlocks them, and only for the sender
  - deactivation cancels both ways, with Move and with Delete, and leaves no lead locked
- **Older scripts use random ids in `pending_transfer_id`, which the foreign key now refuses.** Insert a transfer first in `m2_task1`, `m2_task3`, `m2_task4`, `m3_task2`, `m3_task3`, `m5_task1` and `m5_task3`.
- `m6_seed.sql` and `m6_seed_cleanup.sql`, like the M5 ones (companies "M6T …", safe to run again). For the admin and for `test.invite`: a list "M6 test" with leads in every status (Sold through `mark_sold`), callbacks and follow-ups upcoming, due and overdue, and an import record "m6t-….csv" with skipped rows; plus a second small list. The seed also **sends** through `send_leads`: one whole list and one selection from `test.invite` to the admin, and one from the admin to `test.invite`. So task 2 can check everything as the admin.

### Send dialog (`features/transfers/`)
- `getSendOptions(target)`: the receivers (active, onboarded, not me, by username) and the preview. `target` is `{ listId }` or `{ leadIds }`. `sendLeads(target, toUser, note)` calls the RPC and maps its errors to plain messages.
- `send-leads-dialog.tsx`, loaded on open with a skeleton, as `delete-list-dialog.tsx` does:
  - Title: "Send [list name]", "Send 12 leads" or "Send [company]".
  - **Receiver:** `Combobox`, as in `features/settings/components/preference-controls.tsx`. Preselected if there is only one. Nobody to send to → a short message and no form.
  - **Note** (optional): `Textarea`, "[username] sees this before accepting."
  - Left out: "3 sold leads stay with you." / "2 are already being sent."
  - Warning (`Alert`): `openDealsText` from `lib/admin/users.ts` + who gets the commission. Three versions: the sender is the admin ("If they sell, ana earns the commission."), the receiver is the admin ("…you earn no commission."), or both are callers ("…the commission goes to ana, not you.").
  - Second warning if `due > 0`: "2 have a callback or follow-up due. Nobody can call them until ana accepts."
  - Button: "Send 92 leads", disabled at 0. Toast: "92 leads sent to ana. Waiting for an answer.", with the count the server returned.
- The texts are built in `lib/transfers/summary.ts` (tested).

### Where Send is
- `list-actions-menu.tsx`: **Send…**, used by the Leads page and the list's own page. Disabled for an empty list. Pass it the lead count.
- `lead-selection-bar.tsx`: **Send**, next to Export. Clears the selection afterwards. It must still fit at 390 px.
- `lead-row-actions.tsx` (⋯ on rows and cards): **Send…** between Edit and Delete. Disabled when locked or sold ("Sold leads can't be sent").
- `leads-view.tsx` owns one dialog for the last two, next to `DeleteLeadsDialog`. `refresh()` brings the locked rows back through `mergeServerRows`.

### Locked leads
- Add `transfer:transfers!leads_pending_transfer_id_fkey(recipient:profiles!transfers_to_user_fkey(username))` to `LEAD_FIELDS_SELECT`, so the leads, dashboard and admin queries all get it. Flatten it to `sending_to` in both `toLeadRow` and `toTeamLead`.
- `lead-sending.tsx`: a muted "Sending to ana" with a small icon, under the status badge. Show it in the table, the card, the dashboard's `reminder-section.tsx` and `dashboard-panel.tsx`, the admin's `follow-up-panel.tsx`, and `queue-card.tsx` (in place of "In a pending transfer"). Use the same text in `status-menu.tsx` and the row menu.
- **The expanded view is read-only while locked:** notes and contact details show as text, with "You can't change this lead while it's being sent." Today these inputs stay editable and fail on save. Keep the links, the demo link and the status details.
- **Lists:** `listLists` and `getList` also return `sendingTo`, the receiver of a pending transfer with this `source_list_id` and `from_user` = me. Show "Sending to ana" on the list's row, card and own page, and disable Import, Send and Delete there. Renaming stays possible; the receiver gets the name the list had when it was sent.

**Check:**
- Browser, as the admin: send a whole list with sold leads in it, a selection across pages and from the search over all lists, and a single lead. Counts and warnings match a read-only query.
- A locked lead can't be called, edited, deleted, merged or imported into, and it is marked in the list, search, dashboard and queue.
- `npm test` covers the summary texts.
- Docs: DB.md §2.3, §2.5, §2.10 (no `transfer_items`), §4, §6 and the log; Tech.md §2 (`features/transfers`).

---

## Task 2: Accept, decline, cancel and the "Sent by" label

**Goal:** the receiver answers a transfer at the top of the Leads page, and the sender can cancel it.

### Migration `20261214110000_respond_transfer.sql`
`respond_transfer(p_transfer_id uuid, p_accept boolean, p_target_list_id uuid default null) → uuid`, for the receiver only (else `P0002`). `55000` if it isn't pending any more, with the message `transfer_cancelled` or `transfer_answered`. Locks in the agreed order, and checks the status again after locking.
- **Decline:** `release_transfer(…, 'declined')`, returns null.
- **Accept:**
  1. The list: a new one (`source = 'transfer'`, `list_name`, `sent_by`, `note`, `transfer_id`), or `p_target_list_id`. A target is refused for a whole-list transfer (`22023`) or if the list isn't mine (`P0002`).
  2. The leads get the new `list_id` and `owner_id` and are unlocked. `follow_up_at` moves to the start of the same day in the receiver's timezone, with the expression from `deactivate_user` (`move`). Callbacks, counters, notes and `created_at` stay, so the list keeps its order.
  3. Whole list, and the old list has no leads left: move its `imports` (owner and list) to the new list, then delete the old one. If leads are left (sold, or added meanwhile), the list and its imports stay.
  4. Status `accepted`, `responded_at`. Returns the list id.
- Leave comments where M7 adds the notifications and M8 copies the audits.

`m6_task2_respond_rls.sql`:
- accept to a new list and to an existing one; a whole list that empties, one with a sold lead left, and one that got a new lead meanwhile
- every lead field that must stay the same; follow-up days between two far-apart timezones; imports moved or not
- the sender can't read the leads any more, and the receiver can call them; the calls stay the sender's
- a sale after the move gives the receiver the commission
- the sender or a third person can't respond; a second answer, or an answer after cancel, is refused; decline leaves every lead as it was

### Leads page
- `listPendingTransfers(userId)` → incoming and outgoing, with the other person's username, newest first.
- `transfers-section.tsx` sits above the search box, also during a search and **also when the user has no lists** (a new caller's first list arrives this way; today that branch of `app/(app)/lists/page.tsx` returns only the empty state). It renders nothing when there are no transfers, but stays mounted, because it calls `useRefreshOnReturn` so new transfers show up on return to the tab. `LeadsView` already refreshes on return from another page; make sure that doesn't reload twice.
- **Incoming card:** "ana sent you **Frizeri Osijek**" (or "ana sent you 5 leads"), the lead count, counts per status in the order of the status list ("80 New · 12 No answer · 3 Call later"), the note, how long ago, **Accept** and **Decline**.
  - Accept on a whole list works at once. On selected leads it opens `accept-dialog.tsx`: New list "Leads from ana", or an existing list (searchable). No dialog if the user has no lists.
  - Toast: "95 leads added", with **Open list**.
  - Decline asks first (`AlertDialog`): "The leads stay with ana."
- **Outgoing card**, quieter: "Waiting for ana to accept **Frizeri Osijek** · 95 leads · 2 hours ago", with the note and **Cancel**. No confirmation; the toast says "Transfer cancelled. The leads are yours again."
- The list's own page gets **Cancel** next to its "Sending to ana" text.
- Cancelled or answered meanwhile → a plain message ("ana cancelled this transfer.") and a reload, not an error page.

### "Sent by"
- The Lists page shows it already; check it with real data, including a long note at 390 px.
- Add "Sent by ana" and the note to the list's own page, under the title.
- Merging drops it (exists since M2). Check once.

### Milestone check (production build; admin, and the owner signed in as `test.invite` once)
1. The admin imports a list and sends it. The caller sees the card, accepts it, and has the list, "Sent by", the note and the skipped rows. The admin's old list is gone.
2. The caller makes calls: the dials are theirs, and the admin's earlier ones stay the admin's, on the dashboard and the Users page.
3. The caller sends a selection back. The admin accepts it into an existing list.
4. Decline and cancel, then a call on an unlocked lead.
5. A lead in Demo sent moves with its follow-up day and demo link. After Sold, the receiver has the commission.
6. Deactivate `test.invite` with transfers waiting both ways: they are gone and nothing is locked. Then reactivate.
7. All M6 scripts and the changed M2–M5 scripts PASS; the advisors show nothing new except lint 0029.

Docs: DB.md §2.4, §4, §6 and the log; PRD §8 and §17; Tech.md §2. Then ask the owner to run `m6_seed_cleanup.sql`.

---

## Verification

Each task has its own checks. The rules about who owns, sees and may change a lead are proved by the two RLS scripts. The flow is proved in the browser by task 2's milestone check, with both accounts.
