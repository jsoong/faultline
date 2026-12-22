/** The scan behind both the page and the Rovo agent, so the two can never disagree. */
import { adfToText } from './core/adf';
import { analyze } from './core/analyze';
import type { ScanResult } from './core/api';
import { parseIncidentData, parsePropertyData } from './core/data';
import type { PropertyIssue, Ticket } from './core/types';
import * as jira from './jira';

export const PROPERTY_LABEL = 'faultline-property';
export const DEMO_LABEL = 'faultline-demo';
export const PROPERTY_KEY = 'faultline_property';
export const INCIDENT_KEY = 'faultline_incident';
const TICKET_LIMIT = 500;

const PROPERTY_JQL = `labels = "${PROPERTY_LABEL}" ORDER BY created ASC`;
export const DEMO_JQL = `labels = "${DEMO_LABEL}" ORDER BY created ASC`;
const TICKET_JQL =
  `statusCategory != Done AND (labels is EMPTY OR labels != "${PROPERTY_LABEL}") ` +
  'AND updated >= -365d ORDER BY updated DESC';

/**
 * Reads the portfolio and the open tickets as the current user, then analyzes them.
 * `recentIds` are issues that just changed, which Jira search may not know about yet.
 */
export async function scanJira(recentIds: string[] = []): Promise<ScanResult> {
  const recent = recentIds.slice(0, 50);
  const [propertySearch, ticketSearch, demoSearch] = await Promise.all([
    jira.searchIssues({
      jql: PROPERTY_JQL,
      fields: ['summary'],
      properties: [PROPERTY_KEY],
      limit: TICKET_LIMIT,
      recentIds: recent,
    }),
    jira.searchIssues({
      jql: TICKET_JQL,
      fields: ['summary', 'description', 'status'],
      properties: [INCIDENT_KEY],
      limit: TICKET_LIMIT,
      recentIds: recent,
    }),
    jira.searchIssues({ jql: DEMO_JQL, fields: ['id'], limit: 1, recentIds: recent }),
  ]);

  // Search results can hold an old copy of a property, so issues that just changed are read directly.
  const fresh = new Map<string, unknown>();
  await jira.inBatches(
    ticketSearch.issues.filter((issue) => recent.includes(issue.id)),
    10,
    async (issue) => fresh.set(issue.id, await jira.getIssueProperty(issue.id, INCIDENT_KEY)),
  );

  const properties: PropertyIssue[] = [];
  const unreadable: string[] = [];
  await jira.inBatches(propertySearch.issues, 10, async (issue) => {
    const fromSearch = recent.includes(issue.id) ? undefined : issue.properties?.[PROPERTY_KEY];
    const data = parsePropertyData(fromSearch ?? (await jira.getIssueProperty(issue.id, PROPERTY_KEY)));
    if (data) properties.push({ id: issue.id, key: issue.key, data });
    else unreadable.push(issue.key);
  });

  const tickets = ticketSearch.issues.map((issue): Ticket => ({
    id: issue.id,
    key: issue.key,
    summary: issue.fields.summary ?? '',
    description: adfToText(issue.fields.description),
    done: issue.fields.status?.statusCategory?.key === 'done',
    incident: parseIncidentData(fresh.has(issue.id) ? fresh.get(issue.id) : issue.properties?.[INCIDENT_KEY]),
  }));

  return {
    analysis: analyze(properties, tickets),
    scanned: tickets.length,
    capped: ticketSearch.more,
    unreadable,
    hasDemo: demoSearch.issues.length > 0,
  };
}
