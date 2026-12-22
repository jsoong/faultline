/** Puts matching, the trouble rule and the exposure math together. */
import { displayName, findNames, normalizeName } from './matching';
import { findTroubleWords } from './trouble';
import type {
  Analysis,
  ExposureResult,
  PropertyIssue,
  PropertyResult,
  ReviewItem,
  Status,
  Ticket,
  TicketLink,
  TicketReason,
  TicketResult,
  WorstCase,
} from './types';

const sum = (numbers: number[]) => numbers.reduce((total, n) => total + n, 0);

export function statusOf(atRisk: number, headroom: number): Status {
  if (atRisk === 0) return 'Clear';
  return headroom >= 0 ? 'Exposed' : 'Deficit';
}

/** Picks one readable spelling per company. All-capitals spellings lose, then the shortest wins. */
function chooseNames(properties: PropertyIssue[]): Map<string, string> {
  const names = new Map<string, string>();
  const rank = (name: string) => `${name === name.toUpperCase() ? 1 : 0}${String(name.length).padStart(5, '0')}${name}`;
  for (const { data } of properties) {
    for (const { name } of data.counterparties) {
      const key = normalizeName(name);
      const shown = displayName(name);
      const current = names.get(key);
      if (key && (!current || rank(shown) < rank(current))) names.set(key, shown);
    }
  }
  return names;
}

/** The line that best explains the result, shortened around the interesting words. */
function pickQuote(lines: string[], troubleWords: string[], links: TicketLink[]): string {
  const line =
    lines.find((l) => troubleWords.length > 0 && findTroubleWords(l).length > 0) ??
    lines.find((l) => links.some((link) => l.includes(link.matchedText))) ??
    lines[0] ??
    '';
  if (line.length <= 240) return line;
  const focus = findTroubleWords(line)[0]?.split(' ')[0] ?? links[0]?.matchedText ?? '';
  const start = Math.max(0, line.toLowerCase().indexOf(focus.toLowerCase()) - 100);
  const end = start + 240;
  return `${start > 0 ? '…' : ''}${line.slice(start, end).trim()}${end < line.length ? '…' : ''}`;
}

function readTicket(ticket: Ticket, names: Map<string, string>): TicketResult {
  const text = `${ticket.summary}\n${ticket.description}`;
  const troubleWords = findTroubleWords(text);
  const links = findNames(text, [...names.keys()]).map((match): TicketLink => {
    const decision = ticket.incident?.links[match.key]?.decision;
    return {
      counterpartyKey: match.key,
      counterpartyName: names.get(match.key)!,
      matchedText: match.matchedText,
      state: match.kind === 'exact' ? 'exact' : (decision ?? 'needs-review'),
    };
  });

  const notARisk = Boolean(ticket.incident?.notARisk);
  const named = links.some((l) => l.state === 'exact' || l.state === 'confirmed');
  let reason: TicketReason = 'ignored';
  if (links.length > 0) {
    if (notARisk) reason = 'not-a-risk';
    else if (named && troubleWords.length > 0) reason = 'at-risk';
    else if (links.some((l) => l.state === 'needs-review')) reason = 'needs-review';
    else reason = named ? 'mention' : 'rejected';
  }

  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean);
  return {
    id: ticket.id,
    key: ticket.key,
    summary: ticket.summary,
    quote: pickQuote(lines, troubleWords, links),
    troubleWords,
    links,
    notARisk,
    reason,
  };
}

/** Works out one property for a given set of companies in trouble. */
function measure(property: PropertyIssue, inTrouble: (key: string) => boolean) {
  const { reserve, counterparties } = property.data;
  const atRisk = sum(counterparties.filter((c) => inTrouble(normalizeName(c.name))).map((c) => c.exposure));
  const headroom = reserve - atRisk;
  return { atRisk, headroom, status: statusOf(atRisk, headroom) };
}

/** Finds the healthy company whose failure would push the most properties into Deficit. */
function findWorstCase(
  properties: PropertyIssue[],
  names: Map<string, string>,
  troubled: Map<string, string[]>,
): WorstCase | null {
  const deficitsNow = properties.filter((p) => measure(p, (k) => troubled.has(k)).status === 'Deficit').length;
  const cases = [...names]
    .filter(([key]) => !troubled.has(key))
    .map(([key, name]): WorstCase => {
      const stakes = properties.map((p) => measure(p, (k) => k === key).atRisk);
      const deficits = properties.filter(
        (p) => measure(p, (k) => k === key || troubled.has(k)).status === 'Deficit',
      ).length;
      return {
        counterpartyKey: key,
        counterpartyName: name,
        propertyCount: stakes.filter((stake) => stake > 0).length,
        stake: sum(stakes),
        newDeficits: deficits - deficitsNow,
      };
    })
    .filter((c) => c.stake > 0);
  cases.sort(
    (a, b) =>
      b.newDeficits - a.newDeficits || b.stake - a.stake || a.counterpartyName.localeCompare(b.counterpartyName),
  );
  return cases[0] ?? null;
}

export function analyze(properties: PropertyIssue[], allTickets: Ticket[]): Analysis {
  const names = chooseNames(properties);
  const tickets = allTickets.filter((t) => !t.done).map((t) => readTicket(t, names));

  // Company key -> the tickets that put it in trouble.
  const troubled = new Map<string, string[]>();
  for (const ticket of tickets) {
    if (ticket.reason !== 'at-risk') continue;
    for (const link of ticket.links) {
      if (link.state !== 'exact' && link.state !== 'confirmed') continue;
      troubled.set(link.counterpartyKey, [...(troubled.get(link.counterpartyKey) ?? []), ticket.key]);
    }
  }

  const results = properties.map((property): PropertyResult => ({
    id: property.id,
    key: property.key,
    name: property.data.name,
    reserve: property.data.reserve,
    ...measure(property, (key) => troubled.has(key)),
    exposures: property.data.counterparties.map((c): ExposureResult => {
      const key = normalizeName(c.name);
      return { ...c, key, inTrouble: troubled.has(key), ticketKeys: troubled.get(key) ?? [] };
    }),
  }));
  results.sort((a, b) => a.headroom - b.headroom || a.name.localeCompare(b.name));

  const review = tickets
    .filter((t) => !t.notARisk)
    .flatMap((ticket) =>
      ticket.links
        .filter((link) => link.state === 'needs-review')
        .map((link): ReviewItem => {
          const changesTotals = ticket.troubleWords.length > 0 && !troubled.has(link.counterpartyKey);
          return {
            ticketId: ticket.id,
            ticketKey: ticket.key,
            summary: ticket.summary,
            quote: ticket.quote,
            matchedText: link.matchedText,
            counterpartyKey: link.counterpartyKey,
            counterpartyName: link.counterpartyName,
            troubleWords: ticket.troubleWords,
            addedRisk: changesTotals
              ? sum(properties.map((p) => measure(p, (k) => k === link.counterpartyKey).atRisk))
              : 0,
          };
        }),
    );

  const count = (status: Status) => results.filter((p) => p.status === status).length;
  return {
    totals: { reserve: sum(results.map((p) => p.reserve)), atRisk: sum(results.map((p) => p.atRisk)) },
    counts: { Clear: count('Clear'), Exposed: count('Exposed'), Deficit: count('Deficit') },
    properties: results,
    tickets,
    review,
    worstCase: findWorstCase(properties, names, troubled),
  };
}
