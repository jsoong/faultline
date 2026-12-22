import type { MouseEvent } from 'react';
import { issueUrl, openIssue } from './client';

/**
 * A link to a Jira issue. The address is the real Jira page, so "Copy link" and
 * "Open in new tab" work. Clicks and middle-clicks go through the Forge bridge,
 * because the app runs in an iframe that cannot open tabs.
 */
export function IssueLink({ issueKey }: { issueKey: string }) {
  const open = (event: MouseEvent) => {
    event.preventDefault();
    void openIssue(issueKey);
  };
  return (
    <a
      className="issue-key"
      href={issueUrl(issueKey)}
      onClick={open}
      // Button 1 is the middle button. Button 2 is a right-click, which must keep its menu.
      onAuxClick={(event) => event.button === 1 && open(event)}
    >
      {issueKey}
    </a>
  );
}
