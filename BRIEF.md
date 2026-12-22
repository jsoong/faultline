# Faultline: one-session build brief

You are building a small Atlassian Forge app for a hackathon that closes **today, Tuesday Dec 22, 2026, at 3:00 PM Eastern**. Jason is at the keyboard. A small app that works end to end beats a larger one that half works.

## Clock (Eastern)

Run `Get-Date` at the start and after every slice. Say the time and the slice you just finished.

| Time | Rule |
|---|---|
| First 15 minutes | Slice 1 is deployed to production, so Jason can create the install link early |
| 12:30 PM | Core (slices 1 to 5) is deployed to production. If it is not, cut scope inside the current slice |
| 12:45 PM | Jason decides whether to submit |
| 1:15 PM | Stop coding. Only fixes for something broken in the demo path after this |

Put every question for Jason in the first few minutes. After that, pick the simplest option, write it in `NOTES.md`, and keep going. Never stop to wait for him.

## What it does

Faultline is for facilities and real-estate operations teams that track work in Jira across several properties. It scans ordinary, unlinked Jira tickets, recognizes the contractor or tenant named in them even when the name is abbreviated, and shows how much of each property's reserve is at stake.

**The demo path, which must work:**
1. Open Apps > Faultline on an empty site and click **Seed demo portfolio**.
2. The page shows 4 properties: 2 Clear, 2 Exposed, 0 in Deficit.
3. Create a normal Jira ticket: `Corbel Mech halted roof work, lien filed`.
4. Click **Rescan**. One possible match appears: Corbel Mech = Corbel Mechanical.
5. Click **Confirm**. Two properties drop into Deficit at -$12,000 each.

## Ground rules

- The app is already created. **Never change `app.id` in `manifest.yml`** and never run `forge create` or `forge register`.
- Scopes: `read:jira-work` and `write:jira-work` only. Set them in slice 1 and do not change them, because a scope change forces every site to approve the app again.
- No Forge storage, no Forge LLMs, no external servers, no other Atlassian products. All state lives on Jira issues.
- Your knowledge of Forge may be out of date. Read the current page on developer.atlassian.com before writing manifest entries or Jira search calls. Docs win over this brief on API details.
- You may run `forge lint` and `forge deploy` for development and production. Jason runs `forge install`, accepts the scopes, and creates the sharing link. Do not run `forge uninstall` or delete environments or sites.
- Use `git init` locally and commit after every slice that works. Do not push.
- Jason's machine is Windows with PowerShell. npm scripts must not use bash-only syntax.
- Never show "AI" or "risk score" in the UI. Never write ticket text or company names to logs.

## Architecture

- `src/core/`: plain TypeScript, no `@forge/*` imports, no network calls. Matching, trouble rule and exposure math live here, with unit tests (vitest).
- `src/jira.ts`: every Jira REST call, using `asUser()`.
- `src/index.ts`: resolver functions that fetch, call the core, and return JSON.
- `static/ui/`: React + TypeScript + Vite with `base: './'`. Plain CSS using Atlassian design tokens (`var(--ds-*)`) and `view.theme.enable()`. No component suite and no chart library.
- Add a mock-data mode so `npm run dev` in `static/ui` shows the seeded page in a normal browser without Jira.

### State on Jira issues

- Label `faultline-property` marks a property. Label `faultline-demo` marks every seeded issue.
- Issue property `faultline_property`, on property issues:
  `{ v: 1, name, reserve, counterparties: [{ id, name, role: "vendor"|"tenant", exposure, basis }] }`
- Issue property `faultline_incident`, on ordinary tickets, written only when a person clicks a decision:
  `{ v: 1, links: { "<normalized counterparty>": { decision: "confirmed"|"rejected", by, at } }, notARisk: null | { by, at } }`

## Matching rules

**Normalize:** lowercase; fold accents; `&` becomes `and`; delete `.` and `'`; turn `-` and `/` into spaces; other punctuation into spaces; collapse spaces; drop a leading `the`; drop the legal words `llc inc incorporated corp corporation co company ltd limited lp llp pllc plc`. Keep words like `group` and `services`.

**Compare two words:**
- *Equal.*
- *Abbreviation:* in this table, `mech/mechanical, elec/electrical, maint/maintenance, mgmt/management, svc/services, svcs/services, const/construction, constr/construction, plbg/plumbing, rfg/roofing, med/medical, grp/group, dent/dental, assoc/associates`, or one word is a prefix of the other with at least 4 letters.
- *Typo:* same first letter, and edit distance 1 when the shorter word has 5 to 8 letters, or up to 2 when it has 9 or more.
- *Guard:* these ticket words never match a different word as a prefix or typo: `flooding healing clearing paying seating wiping packing cooking grazing leading main red`.

**Compare names:**
- *Exact:* the normalized words are identical. Applied automatically.
- *Possible match:* same number of words and every pair is equal, an abbreviation or a typo; or identical once spaces are removed; or identical after dropping one trailing `group services solutions holdings associates partners` and at least 2 words remain. Changes no dollar figure until a person clicks Confirm.
- A counterparty whose name is a single word matches only by equal or typo.
- If the same words in a ticket match one counterparty exactly and another only possibly, keep the exact match and drop the other. For one counterparty in one ticket, keep only the best match (`Corbel Medical` inside an exact `Corbel Medical Group` is not a second match).

Scan runs of consecutive words in the ticket summary plus description (flatten the ADF description to text; it may be null). Keep the matched words for display.

**Unit tests that must pass:**

| Ticket or name | Counterparty | Result |
|---|---|---|
| `CORBEL MECHANICAL, L.L.C.` | `Corbel Mechanical LLC` | exact |
| `Mallow & Reed Cafe` | `Mallow and Reed Cafe` | exact |
| `Corbel Mech` | `Corbel Mechanical` | possible |
| `Corbel Mchanical` | `Corbel Mechanical` | possible |
| `Brambleridge Roofing` | `Bramble Ridge Roofing Co` | possible |
| `Corbel Medical Group` | `Corbel Mechanical` | none |
| `Bramble Ridge Plumbing` | `Bramble Ridge Roofing` | none |
| `Harbor flooding` | `Harbor Flooring` | none |
| `Corbel Healing` | `Corbel Heating` | none |
| `Summit Electronic` | `Summit Electric` | none |
| `Corbel main` | `Corbel Maintenance` | none |

## Trouble rule

A ticket counts against a counterparty when it is open (`statusCategory != Done`), names that counterparty (exact, or possible and confirmed), is not marked "Not a risk", and contains a trouble word.

Trouble words, whole word, any case: `stop stopped stopping stoppage stop-work halt halted halting lien liens default defaulted defaulting forbearance overrun overruns delay delayed delays dispute disputed disputes bankrupt bankruptcy insolvent insolvency vacancy vacant vacate vacated vacating evict evicted eviction abandon abandoned terminate terminated termination breach breached delinquent arrears "walked off" "past due" "non-payment" nonpayment`.

Do not count words inside these phrases: `lien waiver`, `lien release`, `no delay`, `without delay`, `no dispute`.

Show which word fired and quote the ticket. A ticket that names a counterparty with no trouble word is listed as "Mention, no trouble signal" and adds $0.

## Exposure math

- At risk = the sum of the property's own declared exposures to counterparties now in trouble. Count each counterparty once per property, however many tickets name it.
- Stressed headroom = reserve - at risk.
- Status: **Clear** when at risk is 0, **Exposed** when headroom is 0 or more, **Deficit** when headroom is below 0.
- Worst case: for each counterparty not yet in trouble, work out the portfolio if it joined. Show the one that puts the most properties into Deficit; break ties by largest total stake.
- Whole dollars, thousands separators, a real minus sign, right-aligned numerals. Show the status in words, not only color.

## Demo data (10 issues)

Company names are invented. Include one line of basis text for each exposure.

| Property | Reserve | Exposures |
|---|---|---|
| Wrenwood Court Apartments | 60,000 | Corbel Mechanical LLC, vendor, 72,000 (roof chiller re-bid and deposit) |
| Larkspur Plaza | 85,000 | Corbel Mechanical, vendor, 38,000 (HVAC mobilization); Mallow & Reed Cafe LLC, tenant, 27,000 (3 months rent) |
| Fellstone Lofts | 40,000 | CORBEL MECHANICAL, L.L.C., vendor, 52,000 (boiler re-bid and deposit); Bramble Ridge Roofing Co, vendor, 15,000 (membrane re-bid) |
| Thistlebank Row Offices | 50,000 | Bramble Ridge Roofing, Inc., vendor, 15,000 (flashing repair re-bid); Mallow and Reed Cafe, tenant, 18,000 (3 months kiosk rent); Corbel Medical Group, tenant, 22,000 (3 months clinic rent) |

Tickets:
1. `Mallow & Reed Cafe asked for rent forbearance for Q1` (trouble)
2. `Quarterly HVAC service scheduled with Corbel Mechanical` (mention only)
3. `Bramble Ridge Roofing submitted lien waiver for winter inspection` (mention only)
4. `Corbel Medical Group lease renewal signed` (mention only)
5. `Roof membrane delivery delayed by supplier` (ignored: no counterparty)
6. `Elevator inspection passed at Fellstone` (ignored)

**Expected numbers. Make both of these unit tests:**

| | After Seed | After the Corbel Mech ticket is confirmed |
|---|---|---|
| Total reserves | $235,000 | $235,000 |
| Total at risk | $45,000 | $207,000 |
| Wrenwood | $60,000 Clear | -$12,000 Deficit |
| Larkspur | $58,000 Exposed | $20,000 Exposed |
| Fellstone | $40,000 Clear | -$12,000 Deficit |
| Thistlebank | $32,000 Exposed | $32,000 Exposed |

Worst case after Seed: Corbel Mechanical, 3 properties, $162,000 at stake, 2 into Deficit.

## Slices, in order

**1. Skeleton in production.** Replace the template with the structure above. Manifest: one `jira:globalPage` titled Faultline, one resolver, the two scopes, and any app metadata the current docs require. The page shows a heading and a count of Jira issues read with `asUser()`. Run lint, then deploy to development and production. Then tell Jason, in one message, to install both and create the sharing link (**Distribution > Sharing** in the developer console; copy it once). Check in the docs that later deploys with no scope change reach existing installs. Do not wait for him; start slice 2.

**2. Core.** Matching, trouble rule and math with the unit tests above. No UI work until they pass.

**3. Scan and Seed.**
- Search with `POST /rest/api/3/search/jql`, always bounded. Properties: `labels = "faultline-property"`. Tickets: `statusCategory != Done AND (labels is EMPTY OR labels != "faultline-property") AND updated >= -365d ORDER BY updated DESC`, up to 500 issues, following `nextPageToken`.
- Ask for the issue properties in the same call if the API returns them; otherwise read them per issue.
- Seed: pick a project where the user can create issues and a standard issue type, preferring Task, with no extra required fields. Let the user change the project. Use the bulk create endpoint if it accepts labels and properties. Show Jira's own error text if it fails. Do not set a priority.
- New issues can lag in search, so pass their IDs in `reconcileIssues` on the scan right after Seed or a decision.
- Refuse to seed twice. **Reset** deletes only issues labelled `faultline-demo`, after a confirmation.

**4. The page.** Top to bottom: header with Rescan and a demo menu; a one-sentence summary built from the results; the worst-case callout; "Needs review" cards with the quoted ticket, Confirm and Not the same; the property table sorted by lowest headroom; the scanned tickets with the reason for each. Clicking a property expands its exposures and the tickets behind them. Include loading, empty (one sentence and the Seed button) and error (with Retry) states. Footer: how many issues were scanned, the 365-day window and the 500 cap.

**5. Decisions.** Confirm, Not the same, Not a risk and Undo, saved to `faultline_incident`. They must survive a reload. Then deploy to production and ask Jason to run the demo path there.

**Only after slice 5 works in production, in this order, and only if it is before 12:45 PM:**

**6. Rovo agent (bonus prize).** One `rovo:agent` named Faultline Analyst with read-only actions (`GET`, `asUser()`) that reuse the same scan: `get-portfolio-exposure` and `get-counterparty-exposure` (input: a name). The prompt says to state only numbers the actions return, cite issue keys, call unconfirmed matches "possible", and give no financial or legal advice. If it is not working in 25 minutes, remove it completely.

**7. Edit a reserve.** Inline edit of a property's reserve, saved to `faultline_property`.

## Before 1:15 PM

- Write `README.md`: what it does, install steps, the demo path as testing instructions, every Forge module used, known limits (general negation and comments are not read, 365 days, 500 tickets, US dollars, exposures are entered by hand), that the demo companies are invented, and that Claude Code was used to build it. Describe only what shipped.
- Run the unit tests, `forge lint` and the final production deploy, commit, and tag the commit `submission`.
- Finish with a short list: what works, what was cut, and anything Jason must avoid showing in the video.
