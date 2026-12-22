# Faultline

Faultline is a Jira app for facilities and real-estate operations teams that track work across several properties.
It reads ordinary, unlinked Jira tickets, recognizes the contractor or tenant named in them even when the name is
abbreviated or misspelled, and shows how much of each property's reserve is at stake.

- **Exact names count automatically.** `CORBEL MECHANICAL, L.L.C.` and `Corbel Mechanical` are the same company.
- **Possible matches wait for a person.** `Corbel Mech` changes no dollar figure until someone clicks Confirm.
- **Every result is explained.** Each ticket shows the company it names and the trouble word that counted.
- **Worst case.** The page names the company whose trouble would push the most properties into Deficit.

Matching uses fixed rules. All data stays on Jira issues: the app has no storage of its own and calls no outside service.

## Install

1. Open the installation link supplied with the submission.
2. Choose a Jira site you administer and accept the two permissions, `read:jira-work` and `write:jira-work`.
3. In Jira, open **Apps > Faultline**.

## Try it (testing instructions)

You need permission to create, edit and delete issues in one Jira project.

1. Open **Apps > Faultline**. On a site with no portfolio, choose a project and click **Seed demo portfolio**.
   This creates 10 issues labelled `faultline-demo`.
2. The page shows 4 properties: 2 Clear, 2 Exposed, 0 in Deficit, with $45,000 at risk.
3. Create a normal Jira ticket with the summary `Corbel Mech halted roof work, lien filed`.
4. Click **Rescan**. One possible match appears: Corbel Mech = Corbel Mechanical.
   Jira search can take a few seconds to include a new ticket. If it is missing, rescan again.
5. Click **Confirm**. Wrenwood Court Apartments and Fellstone Lofts drop into Deficit at −$12,000 each.
6. Click a property to see its exposures and the tickets behind them.
7. Try **Undo** and **Not a risk** under Scanned tickets. Decisions survive a reload.
8. Expand a property and click **Edit reserve**, or click **Add property** to enter one of your own.
9. If the site has Rovo, open Rovo chat, choose the **Faultline Analyst** agent and ask "What is our exposure to
   Corbel Mechanical?"
10. To clean up, choose **Demo > Delete demo issues**. The ticket from step 3 and any property you
    added are yours, so delete those issues in Jira.

## How the numbers work

- **At risk**: the property's own declared exposures to companies now in trouble, each counted once.
- **Stressed headroom**: reserve minus at risk.
- **Status**: Clear when nothing is at risk, Exposed when headroom is zero or more, Deficit when it is below zero.

A ticket counts when it is open, names the company, contains a trouble word such as "halted", "lien" or "past due",
and nobody has marked it Not a risk. Phrases such as "lien waiver" and "no delay" do not count.

## Forge modules used

| Module | Use |
|---|---|
| `jira:globalPage` | The Faultline page, built with Custom UI |
| `rovo:agent` | Faultline Analyst, which answers questions about exposure in Rovo chat |
| `action` | Two read-only actions for the agent: `get-portfolio-exposure` and `get-counterparty-exposure` |
| `function` | The resolver behind the page, and one function for each action |

The agent uses the same scan as the page, so their numbers always agree. It cannot change anything.

Every Jira request runs as the current user, so people see and change only what Jira already allows them to.

## Where the data lives

| On the issue | Meaning |
|---|---|
| Label `faultline-property` | This issue is a property |
| Label `faultline-demo` | This issue was created by Seed |
| Issue property `faultline_property` | Name, reserve and exposures |
| Issue property `faultline_incident` | Review decisions and when they were made, not who made them |

## Known limits

- Reserves and exposures are entered by hand. After a property is saved, only its reserve can be edited in Faultline. To
  change its companies, delete the Jira issue and add the property again.
- General negation is not understood. "The lien was never filed" still counts.
- A trouble word counts against every company named in the same ticket.
- Ticket comments are not read, only the summary and description.
- A scan covers open tickets updated in the last 365 days, up to 500.
- US dollars only.

## Development

```
npm install
npm --prefix static/ui install
npm test                          # unit tests
npm --prefix static/ui run dev    # the page with sample data, no Jira needed
npm run build                     # must run before forge deploy
forge deploy --non-interactive -e development
```

Matching, the trouble rule and the exposure math are in `src/core`, which has no Forge imports. Jira calls are in
`src/jira.ts`, the scan in `src/scan.ts`, resolver functions in `src/index.ts`, agent actions in `src/agent.ts` and the
page in `static/ui`.

## Credits

The demo companies and properties are invented. This app was built with Claude Code.
