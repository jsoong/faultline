/** Resolver functions. Each one fetches from Jira, calls the core and returns JSON to the page. */
import Resolver from '@forge/resolver';
import { adfToText } from './core/adf';
import { analyze } from './core/analyze';
import type { Api, Reply } from './core/api';
import { applyDecision, parseIncidentData, parsePropertyData } from './core/data';
import type { DecisionAction } from './core/data';
import { DEMO_PROPERTIES, DEMO_TICKETS } from './core/demo';
import type { PropertyIssue, Ticket } from './core/types';
import * as jira from './jira';

const PROPERTY_LABEL = 'faultline-property';
const DEMO_LABEL = 'faultline-demo';
const PROPERTY_KEY = 'faultline_property';
const INCIDENT_KEY = 'faultline_incident';
const TICKET_LIMIT = 500;

const PROPERTY_JQL = `labels = "${PROPERTY_LABEL}" ORDER BY created ASC`;
const DEMO_JQL = `labels = "${DEMO_LABEL}" ORDER BY created ASC`;
const TICKET_JQL =
  `statusCategory != Done AND (labels is EMPTY OR labels != "${PROPERTY_LABEL}") ` +
  'AND updated >= -365d ORDER BY updated DESC';

const resolver = new Resolver();

/** Registers a resolver function whose input and output are described in core/api.ts. */
function define<Name extends keyof Api>(
  name: Name,
  work: (input: Api[Name]['input'], accountId: string) => Promise<Api[Name]['output']>,
) {
  resolver.define(name, async ({ payload, context }): Promise<Reply<Api[Name]['output']>> => {
    try {
      return { ok: true, value: await work((payload ?? {}) as Api[Name]['input'], String(context.accountId ?? '')) };
    } catch (error) {
      // Anything else must reach Forge. That includes the error that makes Forge ask the user for access.
      if (error instanceof jira.UserFacingError) return { ok: false, error: error.message };
      throw error;
    }
  });
}

const isIssueId = (value: unknown): value is string => typeof value === 'string' && /^\d+$/.test(value);

define('scan', async ({ recentIds }) => {
  const recent = (Array.isArray(recentIds) ? recentIds : []).filter(isIssueId).slice(0, 50);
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
    const data = parsePropertyData(
      issue.properties?.[PROPERTY_KEY] ?? (await jira.getIssueProperty(issue.id, PROPERTY_KEY)),
    );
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
});

/** Fields the seed fills in, or that Jira fills in by itself. */
const HANDLED_FIELDS = new Set(['project', 'issuetype', 'summary', 'description', 'labels', 'reporter']);

/** Finds an issue type the demo can use. Returns a reason instead when the project has none. */
async function findIssueType(projectId: string): Promise<{ issueTypeId: string } | { reason: string }> {
  const types = (await jira.getIssueTypes(projectId))
    // Level 0 is the standard level. Epics are above it and subtasks are below it.
    .filter((type) => !type.subtask && (type.hierarchyLevel ?? 0) === 0)
    .sort((a, b) => Number(b.name === 'Task') - Number(a.name === 'Task'));
  let reason = 'This project has no standard issue type you can create. Choose another project.';
  for (const type of types) {
    const fields = await jira.getCreateFields(projectId, type.id);
    const extra = fields.filter((f) => f.required && !f.hasDefaultValue && !HANDLED_FIELDS.has(f.fieldId));
    const missing = ['labels', 'description'].filter((id) => !fields.some((f) => f.fieldId === id));
    if (extra.length === 0 && missing.length === 0) return { issueTypeId: type.id };
    reason =
      extra.length > 0
        ? `${type.name} issues in this project also require: ${extra.map((f) => f.name).join(', ')}. Choose another project.`
        : `${type.name} issues in this project cannot set ${missing.join(' or ')} when created. Choose another project.`;
  }
  return { reason };
}

define('seedOptions', async () => {
  const projects = await jira.getCreatableProjects();
  // Service projects often need request details, so they are tried last.
  const ordered = [...projects].sort(
    (a, b) => Number(a.projectTypeKey === 'service_desk') - Number(b.projectTypeKey === 'service_desk'),
  );
  let suggestedId: string | null = null;
  // Checking a project takes a few requests, so only the first ones are tried.
  for (const project of ordered.slice(0, 8)) {
    if ('issueTypeId' in (await findIssueType(project.id))) {
      suggestedId = project.id;
      break;
    }
  }
  return { projects: projects.map(({ id, key, name }) => ({ id, key, name })), suggestedId };
});

const paragraphs = (lines: string[]) => ({
  type: 'doc',
  version: 1,
  content: lines.map((text) => ({ type: 'paragraph', content: [{ type: 'text', text }] })),
});

define('seed', async ({ projectId }) => {
  if (!isIssueId(projectId)) throw new jira.UserFacingError('Choose a project first.');
  const existing = await jira.searchIssues({ jql: DEMO_JQL, fields: ['id'], limit: 1 });
  if (existing.issues.length > 0) {
    throw new jira.UserFacingError('The demo portfolio is already here. Use Reset demo before seeding again.');
  }
  const choice = await findIssueType(projectId);
  if ('reason' in choice) throw new jira.UserFacingError(choice.reason);

  const base = { project: { id: projectId }, issuetype: { id: choice.issueTypeId } };
  const propertyIssues = DEMO_PROPERTIES.map((data): jira.NewIssue => ({
    fields: {
      ...base,
      summary: data.name,
      labels: [PROPERTY_LABEL, DEMO_LABEL],
      description: paragraphs([
        `Reserve: $${data.reserve.toLocaleString('en-US')}`,
        ...data.counterparties.map((c) => `${c.name} (${c.role}): $${c.exposure.toLocaleString('en-US')}. ${c.basis}.`),
      ]),
    },
    properties: [{ key: PROPERTY_KEY, value: data }],
  }));
  const tickets = DEMO_TICKETS.map((summary): jira.NewIssue => ({
    fields: { ...base, summary, labels: [DEMO_LABEL] },
  }));
  return { issueIds: await jira.createIssues([...propertyIssues, ...tickets]) };
});

define('reset', async () => {
  const { issues } = await jira.searchIssues({ jql: DEMO_JQL, fields: ['labels'], limit: 50 });
  // Search can be slightly out of date, so the label is checked again before anything is deleted.
  const demoIssues = issues.filter((issue) => issue.fields.labels?.includes(DEMO_LABEL));
  const failures = (await jira.inBatches(demoIssues, 5, (issue) => jira.deleteIssue(issue.id))).filter(
    (reason) => reason !== null,
  );
  if (failures.length > 0) {
    throw new jira.UserFacingError(
      `${failures.length} of ${demoIssues.length} demo issues could not be deleted. ${failures[0]}`,
    );
  }
  return { issueIds: demoIssues.map((issue) => issue.id) };
});

const LINK_ACTIONS: DecisionAction[] = ['confirm', 'reject', 'undo-link'];
const RISK_ACTIONS: DecisionAction[] = ['not-a-risk', 'undo-not-a-risk'];

define('decide', async ({ ticketId, action, counterpartyKey }, accountId) => {
  const valid =
    isIssueId(ticketId) &&
    (RISK_ACTIONS.includes(action) ||
      (LINK_ACTIONS.includes(action) && typeof counterpartyKey === 'string' && counterpartyKey !== ''));
  if (!valid) throw new jira.UserFacingError('That decision could not be read. Rescan and try again.');

  const current = parseIncidentData(await jira.getIssueProperty(ticketId, INCIDENT_KEY));
  const stamp = { by: accountId, at: new Date().toISOString() };
  await jira.setIssueProperty(ticketId, INCIDENT_KEY, applyDecision(current, action, counterpartyKey, stamp));
  return { issueIds: [ticketId] };
});

export const handler = resolver.getDefinitions();
