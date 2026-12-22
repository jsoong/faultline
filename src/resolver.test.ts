/** Runs the real resolver functions against a small in-memory stand-in for Jira. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Api, Reply } from './core/api';

interface FakeIssue {
  id: string;
  key: string;
  fields: { summary: string; labels: string[]; description?: unknown };
  properties: Record<string, unknown>;
}

const jira = vi.hoisted(() => ({
  issues: [] as unknown[],
  requiredField: false,
  bulkError: false,
  searches: [] as { jql: string; reconcileIssues?: number[] }[],
}));
const issues = () => jira.issues as FakeIssue[];

vi.mock('@forge/api', () => {
  const reply = (status: number, body?: unknown) => ({ ok: status < 300, status, json: async () => body });
  const requestJira = async (path: string, { method, body }: { method: string; body?: string }) => {
    const data = body ? JSON.parse(body) : undefined;
    const all = jira.issues as FakeIssue[];
    if (path === '/rest/api/3/search/jql') {
      jira.searches.push(data);
      const has = (i: FakeIssue, label: string) => i.fields.labels.includes(label);
      const found = all.filter((i) =>
        data.jql.startsWith('labels = "faultline-property"') ? has(i, 'faultline-property')
        : data.jql.startsWith('labels = "faultline-demo"') ? has(i, 'faultline-demo')
        : !has(i, 'faultline-property'),
      );
      const from = Number(data.nextPageToken ?? 0);
      const to = from + data.maxResults;
      return reply(200, { issues: found.slice(from, to), nextPageToken: to < found.length ? String(to) : null });
    }
    if (path.startsWith('/rest/api/3/project/search')) return reply(200, { values: [{ id: '100', key: 'OPS', name: 'Ops' }] });
    if (/issuetypes\?/.test(path)) {
      return reply(200, { issueTypes: [
        { id: '1', name: 'Epic', subtask: false, hierarchyLevel: 1 },
        { id: '2', name: 'Bug', subtask: false, hierarchyLevel: 0 },
        { id: '3', name: 'Task', subtask: false, hierarchyLevel: 0 },
      ] });
    }
    if (/issuetypes\/\d+\?/.test(path)) {
      const field = (fieldId: string, required = false) => ({ fieldId, name: fieldId, required, hasDefaultValue: false });
      const fields = [field('summary', true), field('labels'), field('description')];
      if (jira.requiredField) fields.push(field('Cost center', true));
      return reply(200, { fields, total: fields.length });
    }
    if (path === '/rest/api/3/issue/bulk') {
      if (jira.bulkError) return reply(400, { issues: [], errors: [{ elementErrors: { errors: { labels: 'Not allowed' } } }] });
      const created = data.issueUpdates.map((u: { fields: FakeIssue['fields'] & { issuetype: { id: string } }; properties?: { key: string; value: unknown }[] }) => {
        expect(u.fields.issuetype.id).toBe('3');
        const n = all.length + 1;
        const issue = {
          id: String(n), key: `OPS-${n}`, fields: { ...u.fields, labels: u.fields.labels ?? [] },
          properties: Object.fromEntries((u.properties ?? []).map((p) => [p.key, p.value])),
        };
        all.push(issue);
        return { id: issue.id };
      });
      return reply(201, { issues: created, errors: [] });
    }
    const [, id, key] = path.match(/issue\/(\d+)(?:\/properties\/(\w+))?$/)!;
    const index = all.findIndex((i) => i.id === id);
    if (method === 'DELETE') { all.splice(index, 1); return reply(204); }
    if (method === 'PUT') { all[index].properties[key] = data; return reply(200); }
    return key in all[index].properties ? reply(200, { key, value: all[index].properties[key] }) : reply(404, {});
  };
  return {
    default: { asUser: () => ({ requestJira }) },
    route: (parts: TemplateStringsArray, ...values: unknown[]) => String.raw({ raw: parts }, ...values),
  };
});

const { handler } = await import('./index');
const { getCounterpartyExposure, getPortfolioExposure } = await import('./agent');

async function call<Name extends keyof Api>(name: Name, payload: Api[Name]['input']) {
  const run = handler as unknown as (request: object, context: object) => Promise<Reply<Api[Name]['output']>>;
  return run({ call: { functionKey: name, payload }, context: {} }, { principal: { accountId: 'user-1' } });
}
async function value<Name extends keyof Api>(name: Name, payload: Api[Name]['input']) {
  const reply = await call(name, payload);
  if (!reply.ok) throw new Error(reply.error);
  return reply.value;
}
const addTicket = (id: string, summary: string) =>
  issues().push({ id, key: `OPS-${id}`, fields: { summary, labels: [] }, properties: {} });

beforeEach(() => {
  Object.assign(jira, { issues: [], requiredField: false, bulkError: false, searches: [] });
});

describe('resolver', () => {
  it('runs the demo path: seed, new ticket, confirm, undo, reset', async () => {
    expect((await value('seedOptions', {})).suggestedId).toBe('100');
    const { issueIds } = await value('seed', { projectId: '100' });
    expect(issueIds).toHaveLength(10);

    const seeded = await value('scan', { recentIds: issueIds });
    expect(seeded.analysis.totals).toEqual({ reserve: 235000, atRisk: 45000 });
    expect(jira.searches.at(-1)?.reconcileIssues).toEqual(issueIds.map(Number));

    addTicket('900', 'Corbel Mech halted roof work, lien filed');
    const [item] = (await value('scan', { recentIds: [] })).analysis.review;
    expect(item).toMatchObject({ ticketId: '900', matchedText: 'Corbel Mech' });

    const decision = { ticketId: '900', counterpartyKey: item.counterpartyKey };
    await value('decide', { ...decision, action: 'confirm' });
    // toEqual fails on extra fields, so this also proves that no account ID is saved.
    expect(issues().find((i) => i.id === '900')?.properties.faultline_incident).toEqual({
      v: 1,
      links: { 'corbel mechanical': { decision: 'confirmed', at: expect.any(String) } },
      notARisk: null,
    });
    await value('decide', { ...decision, action: 'not-a-risk' });
    expect(issues().find((i) => i.id === '900')?.properties.faultline_incident).toMatchObject({
      notARisk: { at: expect.any(String) },
    });
    expect(JSON.stringify(issues())).not.toContain('user-1');
    await value('decide', { ...decision, action: 'undo-not-a-risk' });
    const after = await value('scan', { recentIds: ['900'] });
    expect(after.analysis.totals.atRisk).toBe(207000);
    expect(after.analysis.counts.Deficit).toBe(2);

    await value('decide', { ...decision, action: 'undo-link' });
    expect((await value('scan', { recentIds: [] })).analysis.review).toHaveLength(1);

    await value('reset', {});
    expect(issues().map((i) => i.id)).toEqual(['900']);
  });

  it('refuses to seed twice', async () => {
    await value('seed', { projectId: '100' });
    expect(await call('seed', { projectId: '100' })).toMatchObject({ ok: false, error: expect.stringContaining('already here') });
    expect(issues()).toHaveLength(10);
  });

  it('explains required fields and passes on Jira errors', async () => {
    jira.requiredField = true;
    expect(await call('seed', { projectId: '100' })).toMatchObject({ ok: false, error: expect.stringContaining('Cost center') });
    Object.assign(jira, { requiredField: false, bulkError: true });
    expect(await call('seed', { projectId: '100' })).toEqual({ ok: false, error: 'labels: Not allowed' });
  });

  it('adds a real property, edits its reserve and leaves it alone on reset', async () => {
    await value('seed', { projectId: '100' });
    const draft = {
      name: 'Pier 4',
      reserve: '20,000',
      counterparties: [{ name: 'Harbor Flooring', role: 'vendor' as const, exposure: '25,000', basis: 'Lobby floor' }],
    };
    const { issueIds } = await value('addProperty', { projectId: '100', draft });
    const added = issues().find((i) => i.id === issueIds[0])!;
    expect(added.fields.labels).toEqual(['faultline-property']);
    addTicket('901', 'Harbor Flooring in default');
    const pier = async (recentIds: string[]) =>
      (await value('scan', { recentIds })).analysis.properties.find((p) => p.name === 'Pier 4');
    expect(await pier(issueIds)).toMatchObject({ reserve: 20000, headroom: -5000, status: 'Deficit' });

    await value('setReserve', { propertyId: added.id, reserve: '$30,000' });
    expect(await pier(issueIds)).toMatchObject({ reserve: 30000, headroom: 5000, status: 'Exposed' });
    expect(added.properties.faultline_property).toMatchObject({ counterparties: [{ name: 'Harbor Flooring', exposure: 25000 }] });

    expect((await call('setReserve', { propertyId: added.id, reserve: '30k' })).ok).toBe(false);
    expect((await call('setReserve', { propertyId: '901', reserve: '5' })).ok).toBe(false); // An ordinary ticket.
    expect((await call('addProperty', { projectId: '100', draft: { ...draft, name: '' } })).ok).toBe(false);
    await value('reset', {});
    expect(issues().map((i) => i.id)).toEqual([added.id, '901']);
  });

  it('stops at 500 tickets and says so', async () => {
    for (let i = 1; i <= 501; i++) addTicket(String(i), 'Routine check');
    expect(await value('scan', { recentIds: [] })).toMatchObject({ scanned: 500, capped: true, hasDemo: false });
  });

  it('rejects a malformed decision', async () => {
    expect((await call('decide', { ticketId: '../1', action: 'confirm', counterpartyKey: 'x' })).ok).toBe(false);
  });
});

describe('agent actions', () => {
  it('reports the same numbers as the page, and keeps possible matches out of them', async () => {
    await value('seed', { projectId: '100' });
    addTicket('900', 'Corbel Mech halted roof work, lien filed');
    expect(await getPortfolioExposure()).toMatchObject({
      totalReserves: 235000,
      totalAtRisk: 45000,
      propertiesByStatus: { Clear: 2, Exposed: 2, Deficit: 0 },
      possibleMatchesNotCounted: [{ issueKey: 'OPS-900', possibleCompany: 'Corbel Mechanical', wouldAddAtRisk: 162000 }],
      worstCase: { company: 'Corbel Mechanical', totalStake: 162000, morePropertiesIntoDeficit: 2 },
    });

    const before = await getCounterpartyExposure({ name: 'corbel mech' });
    expect(before).toMatchObject({ found: true, nameMatch: 'possible', inTrouble: false, totalStake: 162000 });
    expect(before).toMatchObject({
      tickets: expect.arrayContaining([
        expect.objectContaining({ issueKey: 'OPS-900', standing: 'possible match, not counted' }),
        expect.objectContaining({ standing: 'mention, no trouble signal' }),
      ]),
      properties: expect.arrayContaining([
        expect.objectContaining({ property: 'Fellstone Lofts', statusNow: 'Clear', headroomIfThisCompanyIsInTrouble: -12000, statusIfThisCompanyIsInTrouble: 'Deficit' }),
      ]),
    });

    await value('decide', { ticketId: '900', counterpartyKey: 'corbel mechanical', action: 'confirm' });
    expect(await getCounterpartyExposure({ name: 'Corbel Mechanical LLC' })).toMatchObject({
      nameMatch: 'exact',
      inTrouble: true,
      totalStake: 162000,
      properties: expect.arrayContaining([
        expect.objectContaining({ property: 'Fellstone Lofts', headroomNow: -12000, headroomIfThisCompanyIsInTrouble: -12000 }),
      ]),
    });
  });

  it('asks instead of guessing when the name is unknown or missing', async () => {
    await value('seed', { projectId: '100' });
    expect(await getCounterpartyExposure({ name: 'Acme' })).toMatchObject({ found: false, knownCompanies: expect.any(Array) });
    expect(await getCounterpartyExposure({})).toEqual({ error: 'A company name is required.' });
  });
});
