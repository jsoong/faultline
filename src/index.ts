import Resolver from '@forge/resolver';
import api, { route } from '@forge/api';

const resolver = new Resolver();

// Slice 1 smoke test: proves that asUser() can read Jira in production.
resolver.define('countIssues', async () => {
  const response = await api.asUser().requestJira(route`/rest/api/3/search/jql`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({ jql: 'updated >= -365d ORDER BY updated DESC', maxResults: 500, fields: ['id'] }),
  });
  if (!response.ok) throw new Error(`Jira returned ${response.status}`);
  const page = await response.json();
  return { count: page.issues.length, more: Boolean(page.nextPageToken) };
});

export const handler = resolver.getDefinitions();
