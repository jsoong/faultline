import { openIssue } from './client';

/** Opens the issue in Jira. The app runs in an iframe, so the bridge has to do the navigation. */
export function IssueLink({ issueKey }: { issueKey: string }) {
  return (
    <a
      className="issue-key"
      href={`/browse/${issueKey}`}
      onClick={(e) => {
        e.preventDefault();
        void openIssue(issueKey);
      }}
    >
      {issueKey}
    </a>
  );
}
