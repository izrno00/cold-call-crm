# CallScan: requirements Q&A (rounds 1–3)

Date: 2026-12-11
Purpose: the product owner's answers to three rounds of clarifying questions about the product concept. Use them together with the concept doc to write the scope of work.

Read this together with:
- **Product concept doc**: "Cold calling lead manager with AI web audit — product concept" (the owner will attach it)
- **Sample CSV**: an Outscraper Google Maps export of hair, barber and nail salons in Osijek, Croatia (the owner will attach it)

Where answers conflict, the later round wins. The conflicts are listed in section 5.

> **Note on round 1:** the full text of the 50 round-1 questions and answers was not available when this file was written. Only a summary of the decisions survived. Section 1 lists those decisions. If a round-1 detail is missing here, ask the owner.

---

## 1. Round 1: decisions (summary)

**Product and team**
- Internal tool for the owner's own team: the owner is admin, with 2 callers now and maybe 5–10 later.
- Invite-only accounts. Users find each other by username.
- Stack: Next.js, Supabase (database and auth, with email verification and password reset, no Google login), Vercel, shadcn/ui. Dark mode by default.
- Build order: lists, dashboard, CSV import and admin roles first; web audit second.

**Roles**
- Only the admin can set **Demo sent**, set **Sold** (with a sale amount only the admin can see), and mark commission as paid (the caller sees the paid amount).
- Callers can set **Pending payment**.
- The admin sees each user's dials, positive answers, sales, commissions and follow-ups.

**Dials**
- A dial came from an explicit "Log call" action, with "No answer" as a call outcome. Repeat calls count. Dials logged by mistake are not removed. *(Changed in rounds 2 and 3, see section 5.)*

**Leads and lists**
- Leads are imported from an Outscraper Google Maps CSV (a fixed template). Only the fields in the concept doc are shown.
- A lead belongs only to the list it was imported into.
- Sending leads **moves** them, with their notes and audit, into a new list with an optional note. The recipient can decline.

**Web audit**
- Runs as a background job that takes 2–5 minutes.
- Plain-language report in English by default, or Croatian.
- Optional paid Google ranking check, which the admin can disable per user.
- Leads get a "No website" flag. Re-running an audit replaces the old one.

---

## 2. Findings from the sample CSV (the previous agent's analysis)

- No email, Instagram or Facebook columns. Social links appear only by accident: in the `website` column, or in the booking-link columns.
- `owner_title` repeats the business name; it is not the owner's name. The real owner's name sometimes sits inside the business name, e.g. "…, VL. ANA ŽIVKO".
- The `website` column mixes real sites, Facebook and Instagram pages, booking platforms (Zoyya, lime-booking, Planator), directory listings (mojkvart.hr, polomap, goinfoweb) and free-builder sites (wix.com, netlify.app).
- A separate `booking_appointment_link` column exists, so a lead can have both a website and a booking link.
- Some rows are poor leads: pet groomers, a row named "osijek" with no data, rows with no phone, and `CLOSED_TEMPORARILY` businesses.
- The file was re-saved in Excel: decimals use commas, and long IDs such as `cid` were damaged (e.g. `1,41785E+19`). **`place_id` survived and is the reliable unique ID.**
- Branches of one chain share a website (e.g. "Frizer Osijek R1/R2/R5…" all use frizerosijek.hr), so the website can't be used to find duplicates.
- One file can hold several searches (hair salon, barber shop, nail salon) and nearby places (Višnjevac, Tenja).

**Q33, duplicates.** A duplicate is recognised by `place_id` first, then by phone number. By default it is skipped, and the import shows "N duplicates skipped" with a way to view them.
**Answer:** Agreed on both.

**Q48, extra audit checks.** These don't become new rating badges. The report mentions them when one makes the best opener. Version 1 includes the "Not secure" (no HTTPS) warning and outdated content (e.g. "© 2016", old prices). The Google profile data from the CSV (rating, review count) can be used too.
**Answer:** Agreed.

---

## 3. Round 2: 30 questions and answers

### Statuses and roles

1. **Proposed status list: New, Call later, Demo awaiting, Demo sent (admin only), Pending payment, Sold (admin only), Uninterested, Lost; "No answer" as a call outcome that doesn't change the status. Is that right?**
   Correct, with two changes: **remove Uninterested** (Lost covers it), and **make No answer a status** so callers can come back and call those leads again.
   → Final list: **New, No answer, Call later, Demo awaiting, Demo sent (admin), Pending payment, Sold (admin), Lost.**

2. **Can a caller set Pending payment straight from a call, without a demo?**
   Yes. It will happen sometimes.

3. **Who sends the demo? Does the caller get a notification when it's marked Demo sent?**
   The admin sends all demos. The caller gets a notification and can see when the admin marked their lead as Demo sent or Sold.

4. **Is the 2-day follow-up a call reminder that shows up in the caller's list on that day? Is completing it a normal call?**
   Yes and yes. After the follow-up call the caller changes the status based on what happened.

5. **Can the admin see and edit every user's leads and lists, or only their stats, follow-ups and commissions?**
   Only stats, follow-ups and commissions.

6. **Which statuses count as a positive answer?**
   Demo awaiting and Pending payment. **Sold doesn't count.** It only means the client paid and the admin owes that caller commission. The admin gets no commission on their own sales.

7. **Replacement for the "Demos sold" dashboard card?**
   "Sales this month": leads marked Sold, counted by the month of the sale.

### Commission and money

8. **Is commission fixed, a percentage, or decided each time? Can it be paid in parts?**
   The admin decides the amount for each sale. By default it is paid at once, with an option to mark it as paid in parts.

9. **If leads are sent to another caller and then sell, who gets the commission?**
   The receiver. Sent leads belong to the receiver. Sending usually happens when the original caller can't or doesn't want to call those leads.

10. **Where do callers see their earnings?**
    Both: a brief summary on the dashboard and full detail on a **Payments** page.

11. **Currency?**
    EUR only for now. Later, a currency per lead (for US leads).

12. **What should the admin page show per user?**
    Dials, positive answers, sales, commission paid and owed, and open follow-ups. It must be filterable by month.

### Calls and reminders

13. **Should a lead show its call count (e.g. "3 calls, last: No answer, 2 days ago")? Should anything happen after X no-answers?**
    Show the count: yes. Nothing happens after X no-answers.

14. **Is the call recorded with a "Log call" button, or by the status dropdown itself?**
    **The status dropdown itself records the call.** (This replaces round 1's "Log call" action.)

15. **Email reminders: which events, when, and switchable?**
    Callbacks and follow-ups, sent as **one morning summary email**. Users switch it on or off in their own Settings.

16. **Show working hours or "Open now / Closed" on the lead row?**
    Yes.

### Accounts

17. **Invites and deactivation?**
    The admin enters an email and the user gets a sign-up link. The admin can deactivate a user and chooses whether to **move their leads to the admin account or delete them**.

18. **Must usernames be unique, and can users change them?**
    Yes and yes.

### CSV import

19. **Column mapping:** Company ← `name`, Phone ← `phone`, Website ← `website`, Type ← `type`, City ← `city`, Country ← `country`, Google link ← `location_link`. Owner name?
    The mapping is correct. **Owner name stays empty** on import and users fill it in by hand.

20. **Where do email, Instagram and Facebook come from?**
    All of these sources are valid:
    - Outscraper's email and social add-on columns
    - social links found in the `website` and booking columns of the CSV, moved into the Facebook and Instagram fields at import
    - links found on the business's own site during the web audit
    - typed in by hand

    *(The exact column names of the Outscraper add-on are not known yet, see section 6.)*

21. **A preview step before import where rows can be unticked? Auto-skip rows with no phone or `CLOSED_TEMPORARILY`?**
    Yes and yes.

22. **Should the duplicate check cover only your own lists, or the whole team's?**
    The whole team's.

23. **A downloadable blank CSV template for manually built lists?**
    Yes.

### Website badges

24. **How should these be shown?**
    - Directory listings (mojkvart.hr, polomap, goinfoweb): **No website**
    - Free-builder sites (Wix, Netlify): normal green **Web** badge
    - A website plus a booking link: **show both badges**

### Lists and sending

25. **Merging lists, and the export format?**
    A merged list gets a **new name**. Export uses the template columns plus status, notes and call count.

26. **If a recipient declines sent leads, do they go back to the sender automatically? Will the admin use sending to hand out lists?**
    Yes and yes.

### Web audit

27. **Which extra checks go in version 1, and are they report-only or badges?**
    As agreed in Q48: report-only. Start with "Not secure" and outdated content.

28. **Report language: chosen per audit, or set once per user?**
    Set once per user in Settings.

29. **Ranking-check search phrase: built automatically from type and city (e.g. "frizerski salon Osijek"), or typed by the user?**
    Built automatically by default. The user can type their own instead.

30. **Flag leads with no website, or only a social page, as "No website" automatically on import without spending AI? A per-user daily audit limit or cost cap controlled by the admin?**
    Yes and yes.

---

## 4. Round 3: 10 questions and answers

"OK" means the owner accepted the proposal as written.

1. **What counts as a call:** every status a caller picks counts as one call, including picking the same status again (e.g. "No answer" twice, or moving a callback to a new time). Status changes the admin makes (Demo sent, Sold) don't count.
   **OK.**

2. **Fixing a wrong pick:** an **Undo** is available for about 10 seconds and removes that call. After that the call stays.
   **OK.**

3. **Lost reason:** picking Lost asks for an optional quick reason: Not interested, Already has someone, Too expensive, Business closed, Wrong number, Demo not bought. The reasons feed the stats.
   **OK.**

4. **Admin queue:** an admin page lists every **Demo awaiting** and **Pending payment** lead from all callers, with contact channel and detail, owner, website, the caller's notes and the audit. The admin sets Demo sent and Sold from this page.
   **OK.** *(This is the one place the admin sees other users' leads, in addition to Q5 of round 2.)*

5. **Demo sent:** marking it requires the **demo link**, plus an optional note. The caller sees both on the 2-day follow-up.
   **OK.**

6. **Pending payment:** picking it asks for the same contact channel and detail as Demo awaiting, plus the **price agreed** on the call.
   **OK and OK.**

7. **Commission:** marking Sold opens one form with the sale amount (admin-only) and the commission amount. Payments are recorded as date and amount, and owed = commission minus payments made. Commission is entered when the lead is marked Sold.
   **OK.**

8. **The admin's own dashboard:** own numbers only, or team totals?
   **A switch between "Me" and "Team".**

9. **Notifications:**
   - Demo sent and Sold reach the caller through an **in-app notification bell** (no email).
   - The morning summary email goes out at **08:00 Zagreb time**.
   - The email also lists **overdue callbacks from earlier days**.

10. **Audit limit:** a **number of audits per day** per user, which the admin sets and changes.

---

## 5. Where later answers override earlier ones

| Topic | Earlier | Final |
| --- | --- | --- |
| Recording a call | Round 1: separate "Log call" action | Round 2 Q14: the status dropdown records the call. Round 3 Q1–2: every caller pick counts, admin picks don't, with a 10-second undo |
| "No answer" | A call outcome, not a status | A status (round 2 Q1) |
| "Uninterested" | In the concept doc | Removed; Lost covers it, with an optional reason (round 3 Q3) |
| "Send demo" status | Concept doc name | Renamed "Demo awaiting", followed by the admin's "Demo sent" |
| "Demos sold" card | Concept doc | Replaced by "Sales this month" (round 2 Q7) |
| Positive answer | Concept doc: sale or demo agreed | Demo awaiting + Pending payment; Sold doesn't count (round 2 Q6) |
| Admin's view of other users' leads | Not set | None, except the Demo awaiting / Pending payment queue (round 3 Q4) |
| Audit cost control | Round 1: admin can disable the ranking check per user | Also a per-user daily audit count set by the admin (round 3 Q10) |

---

## 6. Still open or not covered here

Round 1 may have settled some of these, but the summary above doesn't show it. Confirm them with the owner:

- **Badge colours** for each status.
- **Graph periods:** whether "latest month/week" means the current period so far or the last full one.
- **Missed callbacks in the app:** where overdue Call-later leads show up (they are already in the morning email).
- **Outscraper add-on columns:** the exact names of the email and social columns. A sample export with the add-on enabled is needed.
- **Social domains:** the full list of domains that get the purple Social badge, beyond Facebook and Instagram.
- **Booking-platform links** (Zoyya, lime-booking, Planator) in the `website` column: treated as Web, or given their own badge.
- **Batch audits:** how many URLs can be audited at once.
- **Deactivated users:** what happens to their stats and to unpaid commission.
