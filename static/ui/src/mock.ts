/**
 * Sample data for `npm run dev`. It uses the real core, so the numbers behave as they do in Jira.
 * Add ?empty to the URL to start on an empty site, or ?error to see the error state.
 */
import { analyze } from '../../../src/core/analyze';
import type { Api } from '../../../src/core/api';
import { applyDecision, checkPropertyDraft, parseDollars } from '../../../src/core/data';
import { DEMO_PROPERTIES, DEMO_TICKETS } from '../../../src/core/demo';
import type { PropertyIssue, Ticket } from '../../../src/core/types';
import type { Call } from './client';

const makeTicket = (n: number, summary: string): Ticket => ({
  id: String(n),
  key: `OPS-${n}`,
  summary,
  description: '',
  done: false,
  incident: null,
});
const makeProperties = (): PropertyIssue[] =>
  DEMO_PROPERTIES.map((data, i) => ({ id: String(i + 1), key: `OPS-${i + 1}`, data }));
const makeTickets = () => DEMO_TICKETS.map((summary, i) => makeTicket(i + 5, summary));

const flags = new URLSearchParams(location.search);
const userTicket = makeTicket(11, 'Corbel Mech halted roof work, lien filed');
let properties = flags.has('empty') ? [] : makeProperties();
let tickets = flags.has('empty') ? [] : [userTicket, ...makeTickets()];

const handlers: { [Name in keyof Api]: (input: Api[Name]['input']) => Api[Name]['output'] } = {
  scan: () => {
    if (flags.has('error')) throw new Error('Jira returned an error (503) while searching issues.');
    return {
      analysis: analyze(properties, tickets),
      scanned: tickets.length,
      capped: false,
      unreadable: [],
      hasDemo: properties.length > 0,
    };
  },
  seedOptions: () => ({
    projects: [
      { id: '1', key: 'OPS', name: 'Building Operations' },
      { id: '2', key: 'FAC', name: 'Facilities' },
    ],
    suggestedId: '1',
  }),
  seed: () => {
    properties = makeProperties();
    tickets = [...tickets, ...makeTickets()];
    return { issueIds: [] };
  },
  addProperty: ({ draft }) => {
    const checked = checkPropertyDraft(draft);
    if ('error' in checked) throw new Error(checked.error);
    const id = String(100 + properties.length);
    properties = [...properties, { id, key: `OPS-${id}`, data: checked.data }];
    return { issueIds: [] };
  },
  setReserve: ({ propertyId, reserve }) => {
    const amount = parseDollars(reserve);
    if (amount === null) throw new Error('Enter the reserve in whole dollars, for example 60,000.');
    properties = properties.map((p) => (p.id === propertyId ? { ...p, data: { ...p.data, reserve: amount } } : p));
    return { issueIds: [] };
  },
  reset: () => {
    properties = [];
    tickets = tickets.filter((t) => t.id === userTicket.id);
    return { issueIds: [] };
  },
  decide: ({ ticketId, action, counterpartyKey }) => {
    const stamp = { at: new Date().toISOString() };
    tickets = tickets.map((t) =>
      t.id === ticketId ? { ...t, incident: applyDecision(t.incident, action, counterpartyKey, stamp) } : t,
    );
    return { issueIds: [] };
  },
};

export const callMock: Call = async (name, input) => {
  await new Promise((resolve) => setTimeout(resolve, 300));
  return handlers[name](input);
};
