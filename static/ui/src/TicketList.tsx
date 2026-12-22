import type { TicketLink, TicketResult } from '../../../src/core/types';
import type { Decide } from './App';
import { plural, quoted } from './format';
import { IssueLink } from './IssueLink';

const namesOf = (links: TicketLink[]) => links.map((l) => l.counterpartyName).join(', ');

function explain(t: TicketResult): string {
  const counted = t.links.filter((l) => l.state === 'exact' || l.state === 'confirmed');
  switch (t.reason) {
    case 'at-risk':
      return `Counts against ${namesOf(counted)}: ${quoted(t.troubleWords)}`;
    case 'mention':
      return `Mention, no trouble signal: ${namesOf(counted)}`;
    case 'needs-review':
      return 'Possible match, waiting for review';
    case 'not-a-risk':
      return `Marked not a risk: ${namesOf(t.links)}`;
    case 'rejected':
      return `Marked not the same as ${namesOf(t.links)}`;
    case 'ignored':
      return 'Names no company in the portfolio';
  }
}

function Ticket({ ticket, busy, decide }: { ticket: TicketResult; busy: boolean; decide: Decide }) {
  const decided = ticket.links.filter((l) => l.state === 'confirmed' || l.state === 'rejected');
  return (
    <li className="ticket">
      <div>
        <p><IssueLink issueKey={ticket.key} /> {ticket.summary}</p>
        {ticket.links.length > 0 && ticket.quote !== ticket.summary && <p className="quote">“{ticket.quote}”</p>}
        <p className="muted">{explain(ticket)}</p>
        {decided.map((l) => (
          <p className="muted" key={l.counterpartyKey}>
            {l.matchedText} {l.state === 'confirmed' ? '=' : '≠'} {l.counterpartyName}{' '}
            <button className="link" disabled={busy} onClick={() => decide(ticket.id, 'undo-link', l.counterpartyKey)}>
              Undo
            </button>
          </p>
        ))}
      </div>
      {ticket.reason === 'at-risk' && (
        <button disabled={busy} onClick={() => decide(ticket.id, 'not-a-risk')}>Not a risk</button>
      )}
      {ticket.notARisk && (
        <button disabled={busy} onClick={() => decide(ticket.id, 'undo-not-a-risk')}>Undo not a risk</button>
      )}
    </li>
  );
}

export function TicketList({ tickets, busy, decide }: { tickets: TicketResult[]; busy: boolean; decide: Decide }) {
  const related = tickets.filter((t) => t.reason !== 'ignored');
  const ignored = tickets.filter((t) => t.reason === 'ignored');
  const list = (items: TicketResult[]) => (
    <ul>{items.map((t) => <Ticket key={t.id} ticket={t} busy={busy} decide={decide} />)}</ul>
  );
  return (
    <section>
      <h2>Scanned tickets</h2>
      {related.length > 0 ? list(related) : <p className="muted">No open ticket names a company in the portfolio.</p>}
      {ignored.length > 0 && (
        <details>
          <summary>{plural(ignored.length, 'ticket')} ignored: no company in the portfolio is named</summary>
          {list(ignored)}
        </details>
      )}
    </section>
  );
}
