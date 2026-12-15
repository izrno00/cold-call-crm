# CallScan: Product Requirements (PRD)

Last updated: 2026-12-14
Status: approved baseline. This file is the source of truth for **what** to build. [Tech.md](Tech.md) covers **how**, and [DB.md](DB.md) covers the data model.

Sources, in order of authority (later items lose on conflict):
1. This PRD
2. [requirements-qa.md](requirements-qa.md) (the owner's Q&A, rounds 1–3)
3. The original product concept doc ("Cold calling lead manager with AI web audit — product concept")

Anything listed under [Open questions](#16-open-questions) must be confirmed with the owner before building it.

---

## 1. Overview

CallScan is an **internal web app** for a small team of cold callers who sell website builds and redesigns to local small businesses. It combines:

1. **A lead manager**: lists of leads imported from Outscraper (Google Maps) CSV exports.
2. **Call tracking**: every outcome is recorded in one or two clicks and feeds a results dashboard.
3. **An AI web audit**: it reviews a prospect's website and explains, in plain language, the weakness that makes the best opener for the call.
4. **Admin tools**: the owner tracks each caller's results, handles demos and sales, and manages commission payments.

### The sales process the app supports

1. The admin imports a CSV list and sends it to a caller, or a caller imports their own list.
2. Optionally, the caller runs a web audit on a lead's website to find an opener.
3. The caller phones the lead from their own phone and records the outcome with the status dropdown.
4. If the lead wants a demo (a free preview of their new site), the caller sets **Demo awaiting** with the contact channel. The admin builds and deploys the demo, then sets **Demo sent** with the demo link.
5. Two days later the caller gets a **follow-up** reminder and calls again.
6. If the lead agrees to buy, the caller sets **Pending payment** with the agreed price. When the client pays, the admin sets **Sold** and records the sale amount and the caller's commission.
7. The admin pays the commission, in one payment or in parts, and records each payment. The caller sees it on their Payments page.

### Scale and context

- Users: 1 admin plus 2 callers today, up to 5–10 later. Accounts are invite-only.
- Lists: about 100–200 leads each.
- Leads are in Croatia for now; the US and other English-speaking countries come later.
- Used mostly on desktop next to a phone, but every screen must work on a phone too.
- App name: **CallScan**. UI language: English. Theme: dark by default, with light mode available.

---

## 2. Roles and permissions

There are two roles: **admin** (the owner, exactly one in practice) and **caller**. The admin is also a caller: they have their own lists and leads and make their own calls.

| Capability | Caller | Admin |
| --- | --- | --- |
| Own lists and leads: import, add, edit, delete, merge, export | ✅ | ✅ |
| Set New / No answer / Call later / Demo awaiting / Pending payment / Lost on own leads | ✅ | ✅ |
| Set **Demo sent** (any lead, own or a caller's) | ❌ | ✅ |
| Set **Lost** on a caller's lead, from the [Admin queue](#94-admin-queue) | ❌ | ✅ |
| Set **Sold** (any lead) and record the sale amount and commission | ❌ | ✅ |
| Edit or cancel a sale (a **Sold** lead changes only this way) | ❌ | ✅ |
| See **sale amounts** and total revenue | ❌ | ✅ |
| See own commission, payments and amount owed | ✅ | n/a (no commission on own sales) |
| Record commission payments | ❌ | ✅ |
| Send leads or lists to another user | ✅ | ✅ |
| Run web audits (within their daily limit) | ✅ | ✅ |
| Ranking check in audits | Only if the admin allows it | ✅ |
| See other users' stats, follow-ups and commissions | ❌ | ✅ |
| See other users' leads | ❌ | Only in the [Admin queue](#94-admin-queue), follow-ups and sold leads |
| Invite and deactivate users, set audit limits | ❌ | ✅ |

The admin **cannot** browse or edit other users' lists. Their only views of other users' leads are the queue (Demo awaiting, Pending payment, Demo sent), the follow-up overview, and sold or commission records.

---

## 3. Glossary

| Term | Meaning |
| --- | --- |
| **Lead** | One business in a list, with contact details, a status, notes and an optional web audit. |
| **List** | A named collection of leads, usually created by a CSV import. A lead belongs to exactly one list. |
| **Dial** | One recorded call. Every status a **caller** picks on a lead counts as one dial (see [§4.2](#42-dial-rules)). |
| **Positive answer** | A dial whose resulting status is **Demo awaiting** or **Pending payment**. Sold is *not* a positive answer. |
| **Sale** | A lead the admin marked **Sold**. It is counted by the month of the sale. |
| **Callback** | A Call later lead with a scheduled date and time. A callback is **overdue** if its time has passed and nobody has called the lead since. |
| **Follow-up** | A reminder to call a lead 2 days after the admin marked it **Demo sent**. It stays due for 3 days, then it's overdue (see [§4.4](#44-follow-ups)). |
| **Transfer** | Sending leads (a whole list, some leads or one lead) to another user. |
| **Web audit** | The AI's review of a website: 4 ratings and a short plain-language report. |
| **Demo** | A free preview version of the lead's new website, built and deployed by the admin. |

---

## 4. Lead statuses

### 4.1 Status model

Every lead has exactly one status, shown as a coloured badge. The badge is the dropdown used to change it.

| Status | Meaning | Who can set it | Required when set | Counts as a dial | Positive answer |
| --- | --- | --- | --- | --- | --- |
| **New** | Default for imported or manually added leads | System default; a caller can reset to it | Nothing | Yes, if a caller picks it | No |
| **No answer** | Called, nobody picked up (also voicemail, busy) | Caller | Nothing | Yes | No |
| **Call later** | The lead asked to be called back | Caller | Callback date and time | Yes | No |
| **Demo awaiting** | The lead agreed to a demo, which hasn't been sent yet | Caller | Contact channel (Email / WhatsApp / Facebook / Instagram) and contact detail | Yes | **Yes** |
| **Demo sent** | The admin sent the demo | **Admin only** | Demo link (required), note (optional) | No | No |
| **Pending payment** | The lead agreed to buy the website but hasn't paid yet | Caller | Contact channel and detail, **agreed price** (EUR) | Yes | **Yes** |
| **Sold** | The client paid | **Admin only** | Sale amount (admin-only) and commission amount (see [§9.5](#95-sold-and-commission)) | No | No |
| **Lost** | Not interested or no sale | Caller | Optional reason: Not interested, Already has someone, Too expensive, Business closed, Wrong number, Demo not bought | Yes | No |

Rules:
- Callers may move a lead between any statuses except **Demo sent** and **Sold**, and cannot change a lead that is **Sold**. A caller **can** move a **Demo sent** lead, which is the normal result of a follow-up.
- On the admin's **own** leads, the caller statuses work exactly as they do for a caller (they count as the admin's dials). On a **caller's** lead the admin can set only Demo sent, Sold and Lost, and only while the lead is in the [Admin queue](#94-admin-queue) (owner, 2026-12-13). None of those count as dials, and Demo sent and Sold never do.
- A **Sold** lead changes only through **Cancel sale** ([§9.5](#95-sold-and-commission)). Sold has no 10-second Undo.
- Pending payment can be set directly from a call, without a demo.
- Lost can be changed back, because callers sometimes pick it by mistake.
- Only the user who set a status sees prompts for its required fields. Values entered earlier (e.g. a demo contact) are pre-filled.
- **New** and **No answer** save at once. Call later, Demo awaiting, Pending payment and Lost open a pop-up that also shows the lead's note, so one step covers the whole call. Closing the pop-up without saving changes nothing and counts no call.
- **Call later** offers quick picks (In 1 hour, Tomorrow, In 2 days, Next week) plus a calendar and a time, in the user's timezone. Past times can't be picked.
- **Demo contact** is pre-filled from the lead's own contact details. A new one is saved to the lead if that field was empty.
- **Lost** shows the six reasons plus **Skip**.
- **Demo sent** and **Sold** (admin) have their own "Not a call" group in the dropdown. Sending a demo again starts from the last link and note.
- Nothing happens automatically after repeated No answers. A lead never becomes Lost on its own.

### 4.2 Dial rules

- **Picking a status is logging the call.** There is no separate "Log call" button.
- Every pick by a caller counts as one dial, including picking the same status again (e.g. No answer twice, or moving a callback to a new time).
- Picks of the admin-only statuses (Demo sent, Sold) don't count.
- **Undo:** after every pick, a toast offers **Undo** for about 10 seconds. Undo removes that dial and restores the lead's previous status and fields (a note or contact detail typed in the pop-up is kept). After that, the dial stays for good.
- Dials stay in the stats when their lead or list is deleted, or when the lead is sent to another user. A dial belongs to the user who made it.
- Each lead row shows its **call count** and **last outcome**, e.g. "3 calls · last: No answer, 2 days ago". There is no full call-history view (out of scope).

### 4.3 Status badge colours (confirmed by the owner, 2026-12-11)

| Status | Colour |
| --- | --- |
| New | Neutral grey |
| No answer | Slate / muted |
| Call later | Amber |
| Demo awaiting | Sky blue |
| Demo sent | Indigo |
| Pending payment | Orange |
| Sold | Emerald green |
| Lost | Red |

Website badges ([§7.4](#74-website-classification)): **Web** green, **Social** purple, **Booking** teal, **No website** muted (dashed outline).

Colours are defined once as CSS variables (`--status-*` and `--site-*` in `app/globals.css`, light and dark; see the UI rules in [AGENTS.md](../AGENTS.md)). Changing the palette must be a one-file change. Every badge also shows its text, so colour is never the only signal.

### 4.4 Follow-ups

Owner decisions, 2026-12-11:
- A follow-up becomes **due on the 2nd calendar day** after Demo sent, stays **due for 3 days**, and is **overdue** after that. Example: sent on Monday the 14th, due on the 16th, 17th and 18th, overdue from the 19th. Days follow the lead owner's timezone.
- **No answer** on a lead with an open follow-up moves the follow-up to the next day (its 3 days start again), and the row keeps a small "Demo sent" marker.
- Any other status clears the follow-up.
- The lead row shows the follow-up, and whether it's due or overdue. Callbacks are shown the same way.
- While a follow-up is open, the expanded view keeps showing the demo link, sent date and admin's note, also after a No answer.

---

## 5. Accounts and authentication

- **Invite-only.** Public sign-up is turned off. The admin enters an email on the Invites page, and the invitee gets an email link that opens a page to set a **username** and **password**. The email is verified by the invite link itself.
  - Invite links last **24 hours** and work once. The admin can **resend** a pending invite (a fresh link) or **revoke** it (the account the invite created is deleted, so the link stops working; only possible before onboarding is finished).
  - **Links in account emails** (invite, password reset, email change) open a page with a **Continue** button. Only the button uses up the one-time link, so a mail scanner that opens links can't (owner, 2026-12-14; M7). The page's title says what the link is for ("Join CallScan", "Reset your password", "Confirm your new email").
  - **Invites always create callers.** Making someone an admin is a manual SQL step (DB.md §8).
  - Anyone signed in without a username is always sent to the onboarding page.
- Account emails come from `CallScan <noreply@ivanzrno.me>`, sent through Resend, so they reach any address (M7).
- **Login** with email and password. **Password reset** by email. No Google or other social login.
  - Errors never reveal whether an email has an account: login says "Wrong email or password", and "Forgot password" always says "If an account exists for that email, we sent a reset link". One exception: a **deactivated** account's message (below) shows with any password, because Supabase checks the block before the password. Accepted, so that the user knows whom to contact.
- **Passwords:** at least 8 characters, no other rules, with a show/hide toggle. Changing the password in Settings asks for the current one and signs out other devices; so does setting a new one from a reset link.
- **Email change** is confirmed by the **new address only**. The old email keeps working until the link is opened.
- After login the user lands on the **Dashboard**.
- **Usernames** are unique (case-insensitive) and can be changed in Settings. Users find each other by username when sending leads.
- **Deactivation** (admin, from the Users page):
  - The admin chooses whether the user's leads are **moved to the admin** (the lists keep their leads and import records, and are renamed "[username] – [list name]") or **deleted** (with the import records). Deleting asks for the username.
  - Moved follow-ups keep their due day, in the admin's timezone.
  - The user can no longer log in.
  - Their dials, sales and payment history **stay** in the admin stats, marked "inactive".
  - **Unpaid commission stays owed**, and the admin can still record payments against it.
  - Pending transfers to or from the user are cancelled.
  - The dialog first shows the user's lists, leads and **open deals** (Demo awaiting, Demo sent, Pending payment), so the admin can finish those first. Leads moved to the admin are the admin's own: a later sale earns the user **no commission**.
  - A deactivated user who tries to log in sees "This account has been deactivated. Contact your admin."
  - **Reactivate** restores the login, not the leads.
- Logging out is done from Settings (and the user menu).

---

## 6. Dashboard

What's happening this month and what needs doing today. Details below were confirmed by the owner on 2026-12-12 (M4 Q&A).

- **No live updates.** The page reloads its data after the user's own status picks, and when the user returns to the page or the browser tab. Overdue labels update every minute.
- The chosen metric, period and Me / Team are kept in the URL, so they survive a reload. Opening Dashboard from the sidebar starts with the defaults.

The content sits in a centred column of limited width (1152 px), so it doesn't stretch across a wide screen (owner, 2026-12-13). The lead tables keep the full width.

From top to bottom:

### 6.1 Stat cards

| Card | Shows |
| --- | --- |
| **Dials this month** | Dials made in the current calendar month |
| **Positive answers** | This month's dials that resulted in Demo awaiting or Pending payment |
| **Sales this month** | Leads marked Sold this month, counted by the month of the sale and credited to the lead's owner |
| **Call later today** | Callbacks scheduled for today **that haven't been called yet**, including those whose time has already passed. A second line shows all overdue callbacks, earlier days included ("3 overdue"). The card is tinted slightly red when the count is above 0. |

The first three cards also show, in small text, the comparison with the same day of last month ("12 more than by this day last month").

Under the cards, a small **earnings summary** (details confirmed 2026-12-13). Earned and revenue go by the sale date, paid by the payment date.
- **Callers:** commission **earned this month**, **paid this month** and **owed in total**, linking to Payments.
- **Admin:** **revenue this month** (follows the Me / Team switch) and the **commission owed to the team** (the same in both), linking to Sales.

**Admin:** a **Me / Team** switch above the cards, next to the page title (under it on a phone). *Me* shows the admin's own numbers. *Team* shows totals for all users, including deactivated ones. The default is *Me*.

### 6.2 Comparison graph

- A cumulative line graph comparing **the current period so far** with **the same days of the previous period**. The rest of the previous period continues as a **faded line**, so the pace can be compared.
- **Metric selector:** Dials, Positive answers or Sales. One metric at a time. It opens on Dials.
- **Period selector:** Month (this month vs last month) or Week (this week vs last week). **Weeks start on Monday.** It opens on Month.
- The x-axis is the day of the period and runs to the end of the longer month; each line stops at its own last day. The y-axis is the running total. Today's calls so far are included.
- A line above the graph gives the result: "84 dials, 12 more than by this day last month". If last month was shorter (31 March), the comparison is with all of it.

### 6.3 Lists under the graph

- **Overdue callbacks**: Call later leads whose time has passed and that haven't been called since, oldest first, with a red "Overdue" badge. The section is hidden when there are none.
- **Call later today**: today's callbacks whose time hasn't passed yet, by time. One missed earlier today is listed only under Overdue callbacks.
- **Follow-ups**: follow-ups that are due or overdue, overdue first.
- **Recent activity**: the latest 6 calls, newest first, each with the lead, its resulting status and how long ago. Calls only, so Demo sent isn't listed. There's no scrolling. A deleted lead shows its name but can't be opened.

The first three sections show 5 items each, with the company, phone, time and status. **Show all** opens the whole list in a panel from the right (a bottom sheet on mobile).

- **Opening a lead** shows it in the same kind of panel, with the details of the expanded row ([§7.3](#73-lead-row-and-fields)) and a link to its list.
- **Calls can be recorded here** with the status badge, with the usual pop-ups and 10-second Undo. The item stays until the Undo time ends, then leaves the list. The cards, graph and Recent activity update too.
- **In Team mode** (admin), Recent activity shows everyone's calls with the username, and callers' leads can't be opened. The callbacks and follow-ups stay the admin's own, labelled "Yours", while the Call later today card counts the whole team's.

All "today" calculations use the user's timezone (default Europe/Zagreb).

---

## 7. Lists and leads

### 7.1 Lists page

The page is labelled **Leads** in the sidebar and page title (owner, 2026-12-11); its URL stays `/lists`, and the items on it are still called lists.


- Shows every list the user owns: **name**, **number of leads**, **date added**. Lists received from another user carry a muted **"Sent by [username]"** label and the sender's note, if any.
- **Pending incoming transfers** appear at the top with **Accept** / **Decline** buttons (see [§8](#8-sending-leads)).
- Actions on a list:
  - **Import list**: see [§7.2](#72-csv-import).
  - **Create empty list** (for leads added by hand).
  - **Rename**.
  - **Delete**: deletes its leads. Their dials stay in the stats.
  - **Merge**: tick 2 or more lists (checkboxes and a selection bar: "N selected · Merge · Export · Clear", stuck to the bottom on mobile) and give the merged list a **new name**. The leads move with their statuses, the source lists' **imports (skipped rows) move to the merged list**, and the old lists are removed. The merged list drops "Sent by" and the sender's note. Not allowed while a list has leads in a pending transfer.
  - **Export** (⋯ menu, the list page header, or the selection bar for several lists): a CSV with the template columns plus **status (as its label), notes, call_count, callback_at, demo_link, agreed_price**. `;` delimiter, UTF-8 with a BOM, decimal commas, `callback_at` as `YYYY-MM-DD HH:mm` in the user's timezone, `working_hours` as the app's JSON. File name `<list-name>-YYYY-MM-DD.csv`; several lists go into one `callscan-export-YYYY-MM-DD.csv` with an extra first column `list`. An exported file re-imports without losing data (its leads come back as duplicates).
  - **Send** to another user: see [§8](#8-sending-leads).
- **Download blank CSV template** (`callscan-template.csv`, on the Lists header and on the import page): every column the import reads, including `owner_name, email, facebook, instagram`. Status and the other export-only columns are ignored on import.

### 7.2 CSV import

The import accepts the **Outscraper Google Maps export** format (a fixed template) and the app's own blank template, which uses the same column names.

**Column mapping:**

| Lead field | CSV column | Notes |
| --- | --- | --- |
| Company | `name` | Required |
| Phone | `phone` | Required (rows without one are skipped). Stored as shown and also normalized to E.164 for duplicate checks. |
| Website | `website` | Classified, see [§7.4](#74-website-classification) |
| Booking link | `booking_appointment_link` | Optional, its own badge |
| Type | `type` | Free text, e.g. "Hair salon", "Barber shop" |
| City | `city` | |
| Country | `country` | |
| Google link | `location_link` | If missing, the link icon is shown muted |
| Google place ID | `place_id` | Hidden. The reliable unique ID used for duplicate checks. |
| Working hours | `working_hours` | Hidden field, used for Open now / Closed |
| Rating / reviews | `rating`, `reviews` | Hidden, available to the audit report (decimals may use commas) |
| Business status | `business_status` | Used only to skip `CLOSED_TEMPORARILY` rows (and `CLOSED_PERMANENTLY`) |
| Owner name | — | Always empty on import, filled in by hand |
| Email, Facebook, Instagram | Outscraper add-on columns (names TBD) or social links found in `website` / booking columns | See [§7.4](#74-website-classification) |

Header matching is case-insensitive and ignores surrounding spaces. Other columns are ignored. The file may have been re-saved in Excel, so the import handles `;` or `,` delimiters, decimal commas, a BOM, and damaged long numbers (e.g. `cid` is ignored).

**File limits and encoding:** at most **2,000 rows** and **5 MB** per file, with a clear error above that. The file is read as **UTF-8**, falling back to **Windows-1250** (Croatian Excel's plain "CSV" option), so `č/ć/ž/š/đ` survive either way. A tab delimiter and UTF-16 with a BOM (Excel's "Unicode text") also work. Blank lines are skipped. A row with a blank `name` is skipped as invalid, like one with no phone.

**Phones and working hours:** phones are normalized with the row's `country_code` (then `country`), falling back to Croatia. A number that can't be parsed is kept as entered, and is then checked for duplicates by `place_id` only. `working_hours` is read from Outscraper's JSON, falling back to `working_hours_csv_compatible`.

**Import flow** (page `/lists/import`):
1. The user uploads a file (drag and drop or a file picker; it's parsed in the browser) and picks the **destination**: a **New list** (name, defaulting to the file name) or an **Existing list** of theirs ("Import into this list" opens the page with that list chosen). There is no merging during import; merging is done on the Lists page.
2. **Preview:** a summary line ("61 rows · 58 to import · 1 duplicate · 2 closed") and two tabs, **To import** and **Skipped**, each a table of rows with a checkbox (cards on mobile, 50 per page, select all per tab). Skipped rows show the reason: *No phone*, *No name*, *Closed temporarily/permanently*, *Duplicate · in [list] of [username]* ("of you" for the user's own list), or *Duplicate in this file (row n)*. The duplicate check covers **the whole team**: first by `place_id`, then by normalized phone, both against existing leads and within the file (a match in the team's lists wins over one in the file). It runs right after the file is read. A skipped row can be ticked back in to import it anyway, except a row with no name. Leaving the page with a file loaded asks for confirmation.
3. The user unticks any rows they don't want (stored as skipped, reason *Unticked*) and confirms. The server maps every row again and repeats the duplicate check, so a row that became a duplicate after the preview is skipped unless the user had ticked it to import anyway.
4. Result: the list page opens with "**N leads imported · M duplicates skipped · K skipped (no phone/closed)**" (plus "U unticked" when there are any) and **View skipped rows**. The skipped rows are stored with the import. The list page has an **Imports** section (date, file name, counts, View skipped rows), which opens a sheet listing each skipped row's company, phone and reason.

Leads with no website, or only a social or directory page, are marked **No website** at import, without using AI.

### 7.3 Lead row and fields

Visible on the row (empty fields show a muted **"No data"**):

| Field | Display |
| --- | --- |
| Company | Text |
| Phone | Text (a `tel:` link on mobile) |
| Website | Badges, see [§7.4](#74-website-classification). Each badge links to the page; the URL itself isn't shown. |
| Owner name | Text |
| Type | Text |
| City / Country | Text |
| Status | Coloured badge with a dropdown |
| Calls | "3 calls · No answer, 2 days ago" |
| Open now | "Open" / "Closed" / "Opens 9:00", from the working hours, in the lead's local time (Europe/Zagreb for now). Hidden if the hours are unknown. |
| Google link | Small link icon at the end of the row (muted if missing) |
| Audit indicator | A small icon if the lead has an audit (done, running or failed) |

**Expanded view** (a panel that opens under the row):
- **Notes**: a single free-text note per lead, editable inline, saved automatically.
- **Contact details**: email, Facebook, Instagram (editable).
- **Status details**: the callback date and time; the demo channel, contact, demo link, sent date and admin note; the agreed price; the lost reason, as they apply.
- **Web audit**: 4 rating badges and the report, or its progress, or "Couldn't audit: [reason]", plus **Run audit** / **Re-run audit** buttons.

**Desktop columns** (owner, 2026-12-11): Company (type under it), Phone (open hours under it), Website, Owner name, City (country under it), Status, Calls with the Google link at the end. Clicking a row expands it, one at a time.

**List tools:**
- **Search:** by company, phone or owner name. One box in each list, and one on the Leads page that covers all the user's lists. While it has text, the matching leads are shown instead of the lists, each with a link to its list.
- **Filters:** status (multi-select) and website (Web / Social / Booking / No website).
- **Sort:** by company, status, last call, callback time, city or date added. The default is the file order.
- After a status pick, the row **stays in place** even if it no longer matches the filter, until the filter, sort or page changes.
- **Bulk select:** delete, send to a user (M6), run audits (M8), export. Select the page or every lead that matches the filter. There is no bulk status change, because every pick counts as a call.
- **Pagination:** 50 rows per page by default.
- **Add lead** manually (a form with the template fields), **Edit** any visible field (working hours and rating can't be edited), **Delete** a lead.
  - Company and phone are required. If the phone already exists in the team, the form shows "Already in [list] of [username]" with an **Add anyway** button.
  - Deleting leads in Demo awaiting, Demo sent, Pending payment or Sold is allowed, with a warning that shows the counts.

### 7.4 Website classification

Each lead's `website` value (and the booking column) is classified when it's imported or edited:

| Kind | Rule | Badge |
| --- | --- | --- |
| **Social** | The domain is facebook.com (incl. fb.com, m.facebook.com) or instagram.com | Purple **Social**. The link is also copied into the Facebook or Instagram field. |
| **Booking** | The domain is a booking platform: zoyya, lime-booking, planator, booksy, fresha, treatwell (the list can be extended in code) | Its own **Booking** badge |
| **No website** | Empty, or a directory listing: mojkvart.hr, polomap, goinfoweb (the list can be extended in code) | Muted **No website** flag |
| **Web** | Anything else, including free builders (wix, netlify, etc.) | Green **Web** badge |

- A lead with both a real website and a `booking_appointment_link` shows **both** badges.
- A social or booking link found in the booking column is classified the same way. Social links go into the Facebook and Instagram fields.
- **No website** and **Social-only** leads have nothing to audit. The flag itself is the opener.

---

## 8. Sending leads

Details below were confirmed by the owner on 2026-12-13 (M6 Q&A).

- A user can send **a whole list**, **selected leads** or **a single lead** to another user, with an **optional note**. Anyone can send to any active user, picked from a searchable list of usernames. There is no admin page of all transfers.
- Sending **moves** the leads: their status, notes, contact details, call count, last outcome, callback, follow-up and audit all go with them. The sender doesn't keep a copy and can't see what happens to them afterwards.
- **Sold leads can't be sent.** They are left out and stay with the sender, and so are leads that are already being sent. The send dialog says how many.
- **Open deals** (Demo awaiting, Demo sent, Pending payment) can be sent. The dialog warns with their counts and says who gets the commission if they sell. It also warns about callbacks and follow-ups that are due today or overdue.
- While the transfer is **pending**, the leads stay in the sender's list, locked and marked "Sending to [username]", also in the sender's reminders and the admin's queue. There is no time limit. The sender can cancel the transfer at any moment.
- The recipient sees the pending transfer at the top of their Leads page: the sender, the list name, the note, the number of leads and a count per status. Company names and phone numbers show only after accepting. Lists from the admin have to be accepted too.
  - **Accept**: a whole list becomes a **new list** with the original name, the muted label "Sent by [username]" and the note. For selected leads or a single lead, the recipient chooses between a new list "Leads from [username]" (default) and one of their own lists, which gets no label or note. Someone without any lists isn't asked. Accepting is final; the recipient can send the leads back.
  - **Decline**: the leads are unlocked and stay with the sender. The sender gets a notification (from M7).
- **The sender's old list:** after a whole list is accepted, the old list is deleted if it's empty, and its import history (skipped rows) moves to the recipient. If leads are left in it (sold ones, or ones added while it was waiting), it stays with its import history. After sending selected leads the list always stays.
- After the move, the **recipient owns the leads**: future dials are theirs, and any sale is credited to them for commission. Past dials stay with the sender. A follow-up keeps its day if the two users have different timezones.
- The admin uses this to hand out imported lists to callers.

---

## 9. Admin

### 9.1 Users page

A table of all users (active and inactive), **filterable by month** (default: the current month):

| Column | Meaning |
| --- | --- |
| Username / status | Active or Inactive |
| Dials | In the selected month |
| Positive answers | In the selected month |
| Sales | Sold in the selected month |
| Commission | Earned in the selected month; paid and owed are all-time totals. Empty for the admin. |
| Open follow-ups | Follow-ups due or overdue now |
| Lost reasons | The month's total, with the breakdown by reason in a pop-up, from the user's own calls. Lost without a reason counts as "No reason". |

The months offered start at the team's first call or sale. Clicking a user opens a detail view: the same stats (they follow the month; the sales list below them shows every sale), the list of their follow-ups (lead, demo sent date, due date), their sales and commission records, and their settings (**audits per day**, **ranking check allowed**). It is its own page. Actions: **Pay all owed** ([§9.5](#95-sold-and-commission)), **Deactivate** and **Reactivate** (see [§5](#5-accounts-and-authentication)).

### 9.2 Invites

Enter an email to send an invite. Lists pending, accepted and revoked invites (pending first), with when the link was sent and whether it has expired (after 24 hours). A pending invite can be resent (fresh 24-hour link) or revoked (with a confirmation). See [§5](#5-accounts-and-authentication).

### 9.3 Follow-ups overview

The admin sees all follow-ups (their own and every caller's), grouped by user, with the due date and an overdue flag ([§4.4](#44-follow-ups)): overdue first, then due, then upcoming. The admin's own group comes first, then the callers by username. All leads are **read-only** here; opening one shows its contact details, demo link and notes, and the admin's own leads link to their list. Built in M5.

### 9.4 Admin queue

One page listing the leads of all users that wait for the admin, oldest first, in three tabs: **Demo awaiting**, **Pending payment** and **Demo sent** (every open follow-up, also after a No answer). The sidebar shows the number of Demo awaiting and Pending payment leads next to Queue (owner, 2026-12-13). Each entry shows: company, owner (the caller), status, contact channel and detail, agreed price (Pending payment), owner name, website badges and link, the caller's notes, and the audit.

Actions:
- **Mark Demo sent**: requires the **demo link** and takes an optional note. It sets `demo_sent_at` to now and schedules the follow-up for 2 days later. The caller gets a notification.
  In the Demo sent tab the same action sends the link again.
- **Mark Sold**: opens the Sold form ([§9.5](#95-sold-and-commission)).
- **Mark Lost**: with the optional reason. On a caller's lead it isn't a dial and doesn't count in anyone's Lost reasons. On the admin's own lead it is a dial, as everywhere else.

A lead leaves its tab as soon as it is handled, and Undo (10 seconds, not for Sold) brings it back. If the caller has changed the lead in the meantime, the action is refused with "The caller has changed this lead." The audit on each entry comes with M8. Each tab shows at most the 200 leads that have waited the longest.

### 9.5 Sold and commission

- **Mark Sold** opens one form with:
  - **Sale amount** in EUR, **visible only to the admin**, pre-filled from the agreed price.
  - **Commission amount** in EUR, chosen per sale; €0 is allowed. Not asked when the lead belongs to the admin, because the admin gets no commission on their own sales.
  - **Commission already paid** (off by default): records the full payment today.
  - Sale date (default today, can be in the past, not in the future).
  - An optional note that only the admin sees.
- The caller gets a notification ("[Company] was marked Sold").
- **Payments** are recorded on a commission as **date + amount** (+ optional note). One payment is the default; the admin can record several **partial payments**. **Owed = commission − sum of payments.**
- **Pay all owed** (on the user's page) settles every open commission of a user at once, with one date and note.
- The admin can edit or delete payments. Callers see the payment notes.
- The admin can edit a sale (amount, date, commission, note). The commission can't go below what is already paid.
- **Cancel sale** puts the lead back to its previous status and removes the sale and its commission. It isn't possible while payments are recorded; delete those first.
- An **Admin Sales page** lists all sales with the sale amount, commission, paid, owed, caller and date, filterable by month of the **sale date** (or All time), with totals (revenue, commission, paid, owed) for the sales shown.

### 9.6 Audit controls per user

- **Audits per day**: a whole number from 0 to 1000 that the admin sets per user (default 10; 0 means no audits). Further audits are blocked until the next day (Zagreb time).
- **Ranking check allowed**: on or off per user (default off for callers).
- Both are on the user's page, also on the admin's own, and save on change. They can't be changed for an inactive user. They are stored since M5 and take effect with the audits (M8) and the ranking check (M9).

---

## 10. Payments page (callers)

- Summary: **total earned**, **total paid**, **total owed**.
- A table of the caller's sales: company, sale date, **commission amount**, paid so far, owed. The sale amount is **not** shown.
- Payment history: date, amount, note, related sale.
- The dashboard shows a short version of the same summary.
- The admin earns no commission, so Payments isn't in their sidebar; they use the Sales page.

---

## 11. Notifications

### 11.1 In-app bell

Details below were confirmed by the owner on 2026-12-14 (M7 Q&A).

A bell in the header with an unread count. Events:
- **Demo sent** on one of your leads (with the demo link)
- **Sold** on one of your leads, with your commission
- **Lost**, when the admin marks one of your leads Lost, with the reason
- **Sale cancelled** on one of your leads
- **Commission payment recorded** for you
- **Leads received** (pending transfer), **transfer declined** / **accepted**
- **Audit finished / failed** (only for audits that ran in the background)
- **New in the queue** (admin only): a caller set Demo awaiting or Pending payment (owner, 2026-12-13)

Rules:
- **Undo** of a status removes its notification. Demo awaiting or Pending payment picked again on a lead that already has that status gives no second one. A demo sent again does, because its link may have changed.
- **Money is grouped:** Sold with "Commission already paid" is one notification, and so is Pay all owed (with the total). Editing or deleting a payment, or changing a sale, gives none.
- When a sender cancels a transfer, the receiver's "Leads received" disappears.
- **Clicking** a notification marks it as read and opens:
  - Demo sent, Sold, Lost, sale cancelled: the lead in its list, expanded
  - Payment: the Payments page
  - Leads received: the waiting transfer on the Leads page
  - Transfer accepted or declined: the list that was sent, or the Leads page if it's gone or only selected leads were sent
  - New in the queue: the matching queue tab
- If the lead has been deleted or sent on, its notification stays readable but can't be opened.
- New notifications appear live, without a page reload, with a small toast. No sound and no browser push notifications.
- The bell shows the latest 20, with **Show more** and **Mark all read**. There is no separate page. Notifications are deleted after 90 days.

### 11.2 Morning summary email

Details below were confirmed by the owner on 2026-12-14 (M7 Q&A).

- One email per user per day at **08:00 in the user's own timezone**, weekends included, sent **only if there is something to list**:
  - **Overdue** callbacks and follow-ups; they come back every day until they're handled
  - today's callbacks (with times)
  - follow-ups due
- Each item shows the company, the phone, the time or due day, and a link to the lead. At most 10 per section, then "and 5 more". Notes and prices are left out.
- **The admin's email** also says how many leads wait in the queue ("4 leads wait for a demo, 2 for payment"), and is sent if that is all there is. Callers' overdue follow-ups aren't in it.
- Emails are in English and come from `CallScan <noreply@ivanzrno.me>`, as do the account emails ([§5](#5-accounts-and-authentication)).
- Users switch it on or off in **Settings** (default on).
- Demo sent and Sold are **not** emailed; they go to the bell only.

---

## 12. Web audit

### 12.1 Purpose

A quick audit that finds **the website weakness a caller can open the pitch with**, explained so a non-technical business owner understands it immediately. It doesn't aim to be detailed or technical, and it is **not a sales script**.

### 12.2 Starting audits

- **Web Audit page**: enter a URL and start. Several URLs can be entered (one per line). Each becomes its own audit, subject to the daily limit.
- **From a lead**: Run audit / Re-run audit in the expanded view.
- **From a list**: select leads (or all) → **Run audits**. Leads with No website or Social only are skipped automatically.
- Before starting: an **"Include Google ranking check"** toggle (default off), shown only if the admin allows it for the user. The **search phrase** is built automatically from the lead's type and city in the report language (e.g. "frizerski salon Osijek") and can be edited.
- Audits are matched to the user's leads by **normalized domain** (lower-case, no `www.`, no path), whichever way they were started.

### 12.3 Running

- Audits run as **background jobs** and take **2–5 minutes**. The user can leave the page.
- **Progress** is shown on the Web Audit page and on the lead row (e.g. "Fetching site… → Checking speed… → Checking Google ranking… → Writing report…").
- A batch is queued and processed a few at a time (default 2 in parallel per user).
- If the site is down, blocks bots or times out, the audit ends as **"Couldn't audit"** with a plain reason (e.g. "The site didn't respond within 30 seconds"). A failed audit doesn't count against the daily limit.

### 12.4 Output

**Four ratings**, each **Good / Average / Bad**:

| Category | Covers |
| --- | --- |
| **Design** | Looks dated or modern, organization, readability, **mobile responsiveness** |
| **SEO** | Basic foundations (title, description, headings, mobile-friendly, indexable) and, if enabled, the Google ranking for the search phrase |
| **Speed** | Load time and smoothness (mobile) |
| **CTA** | How easy it is to call, book or contact (a visible phone number, booking button, contact form) |

**Report:**
- **300–600 characters**, in the user's report language (**English** by default, or **Croatian**, set in Settings).
- Points out and explains the weakness (or weaknesses) best suited as the **opener**, and why it matters to the business.
- **Plain language only** ("your website doesn't work properly on phones"), never developer jargon ("no semantic HTML").
- It may mention these extra findings **when one of them makes the best opener** (they are not rating badges):
  - **"Not secure"**: no HTTPS, so browsers show a warning
  - **Outdated content**: e.g. "© 2016", old prices or old events
  - **Google profile**: a low rating or few reviews compared with what's typical (from the CSV data)
- It is not a script: no sales lines and no telling the caller what to say.

### 12.5 Storage and sharing

- **Re-running replaces** the previous audit for that domain (per user).
- Audits belong to the user who ran them. When leads are **sent**, their audits go with them (the recipient gets a copy). Audits are otherwise not shared between users.
- The **Web Audit page** lists all of the user's audits: domain or URL, date, the 4 rating badges, status, and the report (expandable). It can be filtered by status and searched by domain.

### 12.6 Cost controls

- A daily audit count per user, set by the admin ([§9.6](#96-audit-controls-per-user)).
- The ranking check is opt-in per audit and must be allowed per user.
- The AI model is configurable (Opus 5.5 by default, Sonnet 5.5 if Opus is too expensive). The token use and estimated cost of each audit are stored so the admin can check real costs.

---

## 13. Settings

- **Profile:** username (unique), email (change with re-verification), password change.
- **Preferences:** audit report language (English / Croatian), morning summary email on/off, theme (Dark / Light, default Dark; no System option), timezone (default Europe/Zagreb). Each saves as soon as it's changed.
  - **Timezone** is a searchable list of all IANA timezones with Europe/Zagreb first, each shown with its current UTC offset.
  - **Theme** is per device (stored in the browser, not the database).
  - Report language and the morning email switch are saved from M1; they take effect with the audit (M8) and the morning email (M7).
- **Log out.**

---

## 14. Non-functional requirements

- **Responsive:** desktop first, fully usable on a phone (lead rows become cards; the status dropdown and tel: links work with one hand).
- **Fast status changes:** a status pick updates the UI immediately, and the dial is saved in the background (optimistic UI with Undo).
- **Security:** row-level security on every table. Callers can never read other users' leads, sale amounts or other users' commission. The service role key is used only on the server.
- **Time:** stored in UTC, shown in the user's timezone. "Today", "this month" and "this week" follow the user's timezone; weeks start on Monday.
- **Currency:** EUR only, formatted `€1.234,56` or `€1,234.56` depending on the user's locale (default `hr-HR`).
- **Accessibility:** keyboard-usable dropdowns and dialogs, visible focus, colour never the only signal (badges have text).
- **App shell** (owner decisions, 2026-12-11):
  - Sidebar: Dashboard, Leads (the lists page, `/lists`), Web Audit, Payments (callers only), plus a collapsible **Admin** group (Users, Queue, Sales, Invites, Follow-ups) shown only to the admin. On desktop the sidebar collapses to icons.
  - Pages that aren't built yet stay in the nav and show a "Coming soon" placeholder (Web Audit included).
  - Mobile: the sidebar opens as a slide-in sheet from the header button. A bottom tab bar may be reconsidered in M10.
  - Header: animated one-click theme switch (Dark / Light), notification bell, user menu (username + role, theme, Settings, Log out).
  - Brand: "CallScan" wordmark with a phone-search icon; fonts Noto Sans (text) and Geist Mono.

---

## 15. Out of scope (future ideas)

- A dialer or click-to-call integration (calls are made from a personal phone for now).
- An AI call-script generator built from the lead and its audit.
- A currency per lead (USD for US leads) and lead-timezone callbacks.
- A full per-lead call-history view.
- Teams/workspaces or selling the app as SaaS.
- Google login.

---

## 16. Open questions

| # | Question | Current default |
| --- | --- | --- |
| 2 | Exact column names of Outscraper's email and social add-on | Not mapped until a sample export with the add-on is provided |
| 3 | How many audits a batch can run in parallel | 2 per user, capped by the daily limit |
| 4 | Ranking-check provider and cost per check | Serper.dev (cheap Google SERP API), to be confirmed in M9 |
| 5 | Final AI model (Opus 5.5 vs Sonnet 5.5) | Opus 5.5, then compare real costs after ~20 audits |

---

## 17. Build plan & status

Agents: **tick items as they're finished** (`[x]`) and add a short note if something deviates from this PRD. Build one milestone at a time, and finish each with lint, typecheck and build passing.

### M0: Foundation
Detailed plan: [tasks/M0-foundation.md](../tasks/M0-foundation.md).
- [x] Theme provider (next-themes, dark default), fonts, app metadata ("CallScan")
- [x] App shell: sidebar navigation (Dashboard, Lists, Web Audit, Payments, Admin*), header with the notification bell and the user menu, mobile nav. The bell works since M7. The sidebar's open/collapsed state isn't restored after reload (reading its cookie would make the whole shell dynamic).
- [x] Supabase clients (server, browser, admin) and `proxy.ts` session refresh and auth redirects. **Pulled forward from M1:** a bare email + password login page and Log out, so the shell can be used.
- [x] Status and badge colour tokens in `globals.css`
- [x] Base migration: extensions, enums, `profiles`, helper functions (`is_admin()`). Only `citext` is installed now; `pg_cron` and `pg_net` come with M7/M8. `is_admin()` is `security invoker` (see DB.md).
- [x] Generated DB types and `.env.example`

### M1: Auth and accounts
- [x] Login, password reset, set-new-password pages (a bare login already exists from M0; M1 finishes it). Email links land on `/auth/confirm` (token-hash flow), using the templates in `supabase/templates/`.
- [x] Admin invite flow (invite email → onboarding page: username and password), with resend and revoke. The one-time Supabase dashboard setup in [supabase/templates/README.md](../supabase/templates/README.md) is done for this project (2026-12-12). Supabase's built-in mailer only delivered to members of the Supabase organization (about 2 emails an hour); M7 task 3 replaces it with Resend SMTP (README §4).
- [x] Settings page (username, email, password, preferences, logout)
- Detailed plan: [tasks/M1-auth-accounts.md](../tasks/M1-auth-accounts.md). Deactivate user **moved to M5** (owner, 2026-12-11), since it needs the Users page and leads.

### M2: Lists and CSV import
Detailed plan: [tasks/M2-lists-import.md](../tasks/M2-lists-import.md) (4 tasks, one session each).
- [x] Lists page (list cards, create, rename, delete): a table on desktop and cards on mobile, plus a read-only `/lists/[listId]` page with pagination (M2 task 1)
- [x] CSV parser, column mapping and website classifier (with unit tests): pure `lib/csv`, `lib/website`, `lib/phone.ts` and `lib/hours.ts`, tested against the sample exports (M2 task 2). No UI yet; task 3 uses them.
- [x] Import preview with automatic skips, team-wide duplicate check, result summary and viewable skipped rows (M2 task 3): `/lists/import`, new or existing list, re-checked on the server, an Imports section on the list page.
- [x] Blank template download, export CSV, merge lists (M2 task 4): export is a GET route `/lists/export?ids=…`. `merge_lists` is applied, and a successful merge was checked in the browser in M3 task 1.

### M3: Leads, statuses and calls
Detailed plan: [tasks/M3-leads-statuses-calls.md](../tasks/M3-leads-statuses-calls.md) (5 tasks, one session each, one per item below). In M3 the admin can set Demo sent on their **own** leads only; callers' leads and Sold come with the M5 queue.
- [x] Lead table (pagination, filters, sort, bulk select, mobile cards), with search in a list and export of selected leads (M3 task 1). Bulk delete was added in task 2.
- [x] Add, edit and delete lead; expanded view with notes and contact details (M3 task 2)
- [x] Status dropdown with required-field dialogs, dial logging, 10-second Undo, Lost reasons (M3 task 3). Deviation: the four pop-ups stay open until the server answers; New and No answer change the row at once. Undo works within 15 s (10 s toast + margin)
- [x] Call count and last outcome, Open now / Closed, callback reminders under the status, search across all lists on the Leads page (M3 task 4). On desktop the last outcome is on a second line under the call count ("3 calls" / "No answer, 2 days ago"); cards show it on one line.
- [x] Follow-up scheduling and display, and Demo sent on the admin's own leads (M3 task 5). Milestone walk-through done as the admin and as a caller (2026-12-12).

### M4: Dashboard
Detailed plan: [tasks/M4-dashboard.md](../tasks/M4-dashboard.md) (4 tasks, one session each, one per item below). The earnings summary **moved to M5** (owner, 2026-12-12), since it needs the commission tables.
- [x] Stat cards (incl. the red tint on Call later today) (M4 task 1). Sales showed 0 until M5 task 5.
- [x] Comparison graph (metric/period selectors, cumulative, faded remainder) (M4 task 2). The dashboard content is now in a centred, limited-width column (owner, 2026-12-13).
- [x] Overdue callbacks, Call later today, follow-ups due, Recent activity, lead side panel (M4 task 3). Each list loads at most 200 leads.
- [x] Admin Me / Team switch (M4 task 4). Milestone walk-through done as the admin and as a caller (2026-12-13).

### M5: Admin
Detailed plan: [tasks/M5-admin.md](../tasks/M5-admin.md) (8 tasks, one session each). The plan's order is different from this list, because most items need the sales tables: sales, payments, queue, follow-ups, dashboard, users, audit settings, deactivation.
- [x] Users page with month filter and user detail (M5 task 6)
- [x] Deactivate user (move or delete leads, ban login) and Reactivate; a deactivated user's login shows "This account has been deactivated. Contact your admin." (moved from M1) (M5 task 8)
- [x] Admin queue (Demo awaiting / Pending payment / Demo sent) with Demo sent, Sold and Lost actions, and a count in the sidebar (M5 task 3). The audit on each entry comes with M8
- [x] Admin Follow-ups page (§9.3): all follow-ups grouped by user, with due date and overdue flag (M5 task 4)
- [x] Sold form, commission, payments (partial), Admin Sales page, cancel sale (M5 tasks 1 and 2; the Sold form on callers' leads came with the queue, task 3)
- [x] Pay all owed, on the user's page (M5 task 6; split from the item above)
- [x] Caller Payments page (M5 task 2)
- [x] Dashboard: real sales numbers (`sales` in `dashboard_daily`) and the earnings summary (moved from M4) (M5 task 5)
- [x] Per-user audit limit and ranking permission, on the user's page (M5 task 7). They take effect with the audits in M8 and M9

### M6: Sending leads
Detailed plan: [tasks/M6-sending-leads.md](../tasks/M6-sending-leads.md) (2 tasks, one session each, one per item below). Notifications about transfers come with M7.
- [x] Send whole list / selected / single lead with a note (M6 task 1)
- [x] Pending transfers: accept, decline, cancel; "Sent by" label (M6 task 2)

### M7: Notifications and email
Detailed plan: [tasks/M7-notifications-email.md](../tasks/M7-notifications-email.md) (3 tasks, one session each, one per item below). The app isn't live yet, so M7 ends with a go-live checklist.
- [x] Notifications table, bell with realtime updates (incl. Demo sent, Sold and payments from M5, and new queue items for the admin) (M7 task 1)
- [x] Morning summary email (08:00 local) and settings toggle (M7 task 2). The cron job is scheduled at go-live with `supabase/setup/morning_email_cron.sql`
- [x] Auth emails through custom SMTP (Resend), and the Continue page for email links (M7 task 3). Resend SMTP is set up in Supabase (2026-12-15). The go-live checklist is in Tech.md §12

### M8: Web audit
- [ ] Audit job table and the worker route (fetch → PageSpeed → AI → save)
- [ ] Claude analysis with structured output (ratings and report, EN/HR)
- [ ] Web Audit page (single and multiple URLs, list, progress, failures)
- [ ] Run from a lead or list selection; domain matching; daily limit
- [ ] Audit shown in the lead's expanded view; audit copied on transfer

### M9: Ranking check
- [ ] SERP provider integration, search-phrase builder, per-user permission

### M10: Polish
- [ ] Empty, loading and error states everywhere; mobile pass; accessibility pass
- [ ] Cost review of audits; final model choice
