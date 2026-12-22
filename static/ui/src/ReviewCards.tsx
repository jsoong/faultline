import type { ReviewItem } from '../../../src/core/types';
import type { Decide } from './App';
import { money, plural, quoted } from './format';
import { IssueLink } from './IssueLink';

function effect(item: ReviewItem): string {
  if (item.troubleWords.length === 0) return 'No trouble signal in this ticket, so confirming adds $0.';
  const words = `Trouble signal: ${quoted(item.troubleWords)}.`;
  return item.addedRisk > 0
    ? `${words} Confirming puts ${money(item.addedRisk)} more at risk.`
    : `${words} ${item.counterpartyName} is already counted, so confirming adds $0.`;
}

export function ReviewCards({ items, busy, decide }: { items: ReviewItem[]; busy: boolean; decide: Decide }) {
  if (items.length === 0) return null;
  return (
    <section>
      <h2>Needs review</h2>
      <p className="muted">
        {plural(items.length, 'possible match', 'possible matches')}. Dollar figures change only after you confirm.
      </p>
      {items.map((item) => (
        <article className="card" key={`${item.ticketId}-${item.counterpartyKey}`}>
          <h3>
            {item.matchedText} = {item.counterpartyName}?
          </h3>
          <blockquote>
            <IssueLink issueKey={item.ticketKey} /> {item.summary}
            {item.quote !== item.summary && <span className="quote">“{item.quote}”</span>}
          </blockquote>
          <p>{effect(item)}</p>
          <div className="actions">
            <button className="primary" disabled={busy} onClick={() => decide(item.ticketId, 'confirm', item.counterpartyKey)}>
              Confirm
            </button>
            <button disabled={busy} onClick={() => decide(item.ticketId, 'reject', item.counterpartyKey)}>
              Not the same
            </button>
          </div>
        </article>
      ))}
    </section>
  );
}
