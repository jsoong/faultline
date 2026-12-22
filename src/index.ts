/** Resolver functions. Each one fetches from Jira, calls the core and returns JSON to the page. */
import Resolver from '@forge/resolver';
import type { Api, Reply } from './core/api';
import { applyDecision, checkPropertyDraft, parseDollars, parseIncidentData, parsePropertyData } from './core/data';
import type { DecisionAction } from './core/data';
import { DEMO_PROPERTIES, DEMO_TICKETS } from './core/demo';
import type { PropertyData } from './core/types';
import * as jira from './jira';
import { DEMO_JQL, DEMO_LABEL, INCIDENT_KEY, PROPERTY_KEY, PROPERTY_LABEL, scanJira } from './scan';

const resolver = new Resolver();

/** Registers a resolver function whose input and output are described in core/api.ts. */
function define<Name extends keyof Api>(
  name: Name,
  work: (input: Api[Name]['input']) => Promise<Api[Name]['output']>,
) {
  resolver.define(name, async ({ payload }): Promise<Reply<Api[Name]['output']>> => {
    try {
      return { ok: true, value: await work((payload ?? {}) as Api[Name]['input']) };
    } catch (error) {
      // Anything else must reach Forge. That includes the error that makes Forge ask the user for access.
      if (error instanceof jira.UserFacingError) return { ok: false, error: error.message };
      throw error;
    }
  });
}

const isIssueId = (value: unknown): value is string => typeof value === 'string' && /^\d+$/.test(value);

define('scan', ({ recentIds }) => scanJira((Array.isArray(recentIds) ? recentIds : []).filter(isIssueId)));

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

/** Works out the project and issue type for new issues, or explains why the project cannot be used. */
async function newIssueBase(projectId: unknown) {
  if (!isIssueId(projectId)) throw new jira.UserFacingError('Choose a project first.');
  const choice = await findIssueType(projectId);
  if ('reason' in choice) throw new jira.UserFacingError(choice.reason);
  return { project: { id: projectId }, issuetype: { id: choice.issueTypeId } };
}

type IssueBase = Awaited<ReturnType<typeof newIssueBase>>;

function propertyIssue(base: IssueBase, data: PropertyData, extraLabels: string[] = []): jira.NewIssue {
  // The description holds no amounts, because it would go out of date when the reserve is edited.
  const text = 'This issue stores a property for Faultline. See its reserve and exposures in Apps > Faultline.';
  return {
    fields: {
      ...base,
      summary: data.name,
      labels: [PROPERTY_LABEL, ...extraLabels],
      description: { type: 'doc', version: 1, content: [{ type: 'paragraph', content: [{ type: 'text', text }] }] },
    },
    properties: [{ key: PROPERTY_KEY, value: data }],
  };
}

define('seed', async ({ projectId }) => {
  const existing = await jira.searchIssues({ jql: DEMO_JQL, fields: ['id'], limit: 1 });
  if (existing.issues.length > 0) {
    throw new jira.UserFacingError('The demo portfolio is already here. Delete it from the Demo menu before seeding again.');
  }
  const base = await newIssueBase(projectId);
  const properties = DEMO_PROPERTIES.map((data) => propertyIssue(base, data, [DEMO_LABEL]));
  const tickets = DEMO_TICKETS.map((summary): jira.NewIssue => ({
    fields: { ...base, summary, labels: [DEMO_LABEL] },
  }));
  return { issueIds: await jira.createIssues([...properties, ...tickets]) };
});

define('addProperty', async ({ projectId, draft }) => {
  const checked = checkPropertyDraft(draft);
  if ('error' in checked) throw new jira.UserFacingError(checked.error);
  return { issueIds: await jira.createIssues([propertyIssue(await newIssueBase(projectId), checked.data)]) };
});

define('setReserve', async ({ propertyId, reserve }) => {
  const amount = parseDollars(reserve);
  if (amount === null) throw new jira.UserFacingError('Enter the reserve in whole dollars, for example 60,000.');
  if (!isIssueId(propertyId)) throw new jira.UserFacingError('That property could not be read. Rescan and try again.');
  // Read the stored value first, so only the reserve changes and other edits are kept.
  const current = parsePropertyData(await jira.getIssueProperty(propertyId, PROPERTY_KEY));
  if (!current) throw new jira.UserFacingError('That property could not be read. Rescan and try again.');
  await jira.setIssueProperty(propertyId, PROPERTY_KEY, { ...current, reserve: amount });
  return { issueIds: [propertyId] };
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

define('decide', async ({ ticketId, action, counterpartyKey }) => {
  const valid =
    isIssueId(ticketId) &&
    (RISK_ACTIONS.includes(action) ||
      (LINK_ACTIONS.includes(action) && typeof counterpartyKey === 'string' && counterpartyKey !== ''));
  if (!valid) throw new jira.UserFacingError('That decision could not be read. Rescan and try again.');

  const current = parseIncidentData(await jira.getIssueProperty(ticketId, INCIDENT_KEY));
  const stamp = { at: new Date().toISOString() };
  await jira.setIssueProperty(ticketId, INCIDENT_KEY, applyDecision(current, action, counterpartyKey, stamp));
  return { issueIds: [ticketId] };
});

export const handler = resolver.getDefinitions();
