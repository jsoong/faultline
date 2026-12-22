/**
 * Every Jira REST call the app makes.
 * All of them use asUser(), so Jira applies the permissions of the person
 * looking at the page. The app can never show or change more than they can.
 */
import api, { route } from '@forge/api';
import type { Route } from '@forge/api';

/** A failure that is safe and useful to show to the person using the page. */
export class UserFacingError extends Error {}

export interface JiraIssue {
  id: string;
  key: string;
  fields: {
    summary?: string;
    description?: unknown;
    labels?: string[];
    status?: { statusCategory?: { key?: string } };
  };
  properties?: Record<string, unknown>;
}

interface JiraErrorBody {
  errorMessages?: string[];
  errors?: Record<string, string>;
}

export function errorText(body: JiraErrorBody | null | undefined): string {
  const fieldErrors = Object.entries(body?.errors ?? {}).map(([field, text]) => `${field}: ${text}`);
  return [...(body?.errorMessages ?? []), ...fieldErrors].join(' ');
}

async function send(path: Route, method = 'GET', body?: unknown) {
  return api.asUser().requestJira(path, {
    method,
    headers: { Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

type JiraResponse = Awaited<ReturnType<typeof send>>;

async function failure(response: JiraResponse, doing: string): Promise<UserFacingError> {
  const body = (await response.json().catch(() => null)) as JiraErrorBody | null;
  // Only the step and the status are logged. Jira's text can contain ticket content.
  console.error(`Jira request failed while ${doing}: ${response.status}`);
  return new UserFacingError(errorText(body) || `Jira returned an error (${response.status}) while ${doing}.`);
}

async function request<T>(doing: string, path: Route, method = 'GET', body?: unknown): Promise<T> {
  const response = await send(path, method, body);
  if (!response.ok) throw await failure(response, doing);
  return (response.status === 204 ? undefined : await response.json()) as T;
}

/** Runs `work` on every item, a few at a time, to stay clear of Jira's rate limits. */
export async function inBatches<T, R>(items: T[], size: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += size) {
    results.push(...(await Promise.all(items.slice(i, i + size).map(work))));
  }
  return results;
}

export interface SearchOptions {
  jql: string;
  fields: string[];
  properties?: string[];
  limit: number;
  /** Search can lag behind recent changes. Jira double-checks these issues (50 at most). */
  recentIds?: string[];
}

export async function searchIssues(options: SearchOptions): Promise<{ issues: JiraIssue[]; more: boolean }> {
  const issues: JiraIssue[] = [];
  let nextPageToken: string | undefined;
  do {
    const page = await request<{ issues?: JiraIssue[]; nextPageToken?: string | null }>(
      'searching issues',
      route`/rest/api/3/search/jql`,
      'POST',
      {
        jql: options.jql,
        fields: options.fields,
        maxResults: Math.min(100, options.limit - issues.length),
        ...(options.properties ? { properties: options.properties } : {}),
        ...(options.recentIds?.length ? { reconcileIssues: options.recentIds.slice(0, 50).map(Number) } : {}),
        ...(nextPageToken ? { nextPageToken } : {}),
      },
    );
    issues.push(...(page.issues ?? []));
    nextPageToken = page.nextPageToken ?? undefined;
  } while (nextPageToken && issues.length < options.limit);
  return { issues: issues.slice(0, options.limit), more: Boolean(nextPageToken) || issues.length > options.limit };
}

/** Reads one issue property. Returns null when the issue or the property does not exist. */
export async function getIssueProperty(issueId: string, key: string): Promise<unknown> {
  const response = await send(route`/rest/api/3/issue/${issueId}/properties/${key}`);
  if (response.status === 404) return null;
  if (!response.ok) throw await failure(response, 'reading an issue property');
  return ((await response.json()) as { value: unknown }).value;
}

export async function setIssueProperty(issueId: string, key: string, value: unknown): Promise<void> {
  const response = await send(route`/rest/api/3/issue/${issueId}/properties/${key}`, 'PUT', value);
  if (!response.ok) throw await failure(response, 'saving to the issue');
}

export interface Project {
  id: string;
  key: string;
  name: string;
  projectTypeKey?: string;
}

/** Projects in which the current user can create issues. */
export async function getCreatableProjects(): Promise<Project[]> {
  const page = await request<{ values: Project[] }>(
    'listing projects',
    route`/rest/api/3/project/search?action=create&orderBy=name&maxResults=100`,
  );
  return page.values;
}

export interface IssueType {
  id: string;
  name: string;
  subtask: boolean;
  hierarchyLevel?: number;
}

export async function getIssueTypes(projectId: string): Promise<IssueType[]> {
  const page = await request<{ issueTypes?: IssueType[] }>(
    'reading issue types',
    route`/rest/api/3/issue/createmeta/${projectId}/issuetypes?maxResults=100`,
  );
  return page.issueTypes ?? [];
}

export interface CreateField {
  fieldId: string;
  name: string;
  required: boolean;
  hasDefaultValue?: boolean;
}

export async function getCreateFields(projectId: string, issueTypeId: string): Promise<CreateField[]> {
  const fields: CreateField[] = [];
  let total = 0;
  do {
    const page = await request<{ fields?: CreateField[]; results?: CreateField[]; total?: number }>(
      'reading create fields',
      route`/rest/api/3/issue/createmeta/${projectId}/issuetypes/${issueTypeId}?startAt=${fields.length}&maxResults=100`,
    );
    const batch = page.fields ?? page.results ?? [];
    if (batch.length === 0) break;
    fields.push(...batch);
    total = page.total ?? fields.length;
  } while (fields.length < total);
  return fields;
}

export interface NewIssue {
  fields: Record<string, unknown>;
  properties?: { key: string; value: unknown }[];
}

/** Creates up to 50 issues in one call. Throws when any of them fails. */
export async function createIssues(issues: NewIssue[]): Promise<string[]> {
  const response = await send(route`/rest/api/3/issue/bulk`, 'POST', { issueUpdates: issues });
  const body = (await response.json().catch(() => null)) as
    | (JiraErrorBody & { issues?: { id: string }[]; errors?: unknown })
    | null;
  // Bulk create reports each failed issue in a list, even when others succeeded.
  const failed = Array.isArray(body?.errors) ? (body.errors as { elementErrors?: JiraErrorBody }[]) : [];
  const created = body?.issues ?? [];
  if (response.ok && failed.length === 0) return created.map((issue) => issue.id);

  console.error(`Jira request failed while creating issues: ${response.status}, ${failed.length} failed`);
  const reasons = failed.length > 0 ? failed.map((f) => errorText(f.elementErrors)) : [errorText(body as JiraErrorBody)];
  const reason = [...new Set(reasons.filter(Boolean))].join(' ') || `Jira returned an error (${response.status}).`;
  throw new UserFacingError(
    created.length > 0 ? `${reason} ${created.length} demo issues were created. Use the Demo menu to delete them.` : reason,
  );
}

/** Deletes one issue. Returns null on success, or Jira's reason for refusing. */
export async function deleteIssue(issueId: string): Promise<string | null> {
  const response = await send(route`/rest/api/3/issue/${issueId}`, 'DELETE');
  if (response.ok || response.status === 404) return null;
  return (await failure(response, 'deleting an issue')).message;
}
