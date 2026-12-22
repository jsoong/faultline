import { useEffect, useState } from 'react';
import { invoke, view } from '@forge/bridge';

export function App() {
  const [text, setText] = useState('Counting Jira issues…');
  useEffect(() => {
    view.theme.enable().catch(() => undefined);
    invoke('countIssues')
      .then((response) => {
        const r = response as { count: number; more: boolean };
        setText(`${r.count}${r.more ? '+' : ''} Jira issues updated in the last 365 days.`);
      })
      .catch((e: Error) => setText(`Could not read Jira: ${e.message}`));
  }, []);
  return (
    <main>
      <h1>Faultline</h1>
      <p>{text}</p>
    </main>
  );
}
