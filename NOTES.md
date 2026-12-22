# Build notes

Choices made where the brief was silent or two instructions disagreed.

- **Custom UI and TypeScript.** `AGENTS.md` asks for UI Kit and plain JavaScript. `BRIEF.md` asks for Custom UI and
  TypeScript, and is specific to this app, so it wins.
- **Longer exact name wins.** If "Corbel Medical" and "Corbel Medical Group" were both in a portfolio, a ticket naming
  the Group would count only for the Group.
- **Plural phrases.** "lien waivers", "lien releases" and "no delays" are treated like the singular phrases in the brief.
- **Lines are scanned separately**, so a name cannot join the end of one paragraph to the start of the next.
- **Possible matches without a trouble word** also appear under Needs review, and say that confirming adds $0.
- **Search lag.** Changed issue IDs are kept in the browser tab for 10 minutes and sent as `reconcileIssues`. The
  decision on those issues is also read directly. A ticket created in Jira itself can still take a few seconds to appear.
- **Reset** deletes up to 50 issues per click. Seed creates 10.
- **Reset keeps your own tickets**, including decisions on them. Before repeating the demo, delete the Corbel Mech ticket
  or click Undo on it. Otherwise the next Seed starts with two properties already in Deficit.
- **No account IDs are stored.** The brief's `by` field was removed from `faultline_incident` at Jason's request. Only the
  time of each decision is kept.
- **Rovo agent.** It answers unknown or ambiguous company names with a question instead of a guess. It needed no new scope.
- **Property issue descriptions hold no amounts**, because they would be wrong after the reserve is edited.
- **Reserve edits** change only the reserve and keep everything else stored on the property.
