import { Fragment, useState } from 'react';
import type { ExposureResult, PropertyResult, TicketResult } from '../../../src/core/types';
import { money, quoted } from './format';
import { IssueLink } from './IssueLink';
import { ReserveEditor } from './ReserveEditor';
import type { SaveReserve } from './ReserveEditor';

function Exposure({ exposure, tickets }: { exposure: ExposureResult; tickets: TicketResult[] }) {
  const behind = tickets.filter((t) => exposure.ticketKeys.includes(t.key));
  return (
    <li>
      <div className="exposure">
        <span>
          <strong>{exposure.name}</strong> <span className="muted">{exposure.role}, {exposure.basis}</span>
        </span>
        <span className="number">
          {money(exposure.exposure)} {exposure.inTrouble ? 'at risk' : 'not at risk'}
        </span>
      </div>
      {behind.map((t) => (
        <p className="evidence" key={t.id}>
          <IssueLink issueKey={t.key} /> {t.summary} <span className="muted">({quoted(t.troubleWords)})</span>
        </p>
      ))}
    </li>
  );
}

interface Props {
  properties: PropertyResult[];
  tickets: TicketResult[];
  busy: boolean;
  onSaveReserve: SaveReserve;
  onAddProperty: () => void;
}

export function PropertyTable({ properties, tickets, busy, onSaveReserve, onAddProperty }: Props) {
  const [openId, setOpenId] = useState('');
  return (
    <section>
      <div className="section-header">
        <h2>Properties</h2>
        <button onClick={onAddProperty} disabled={busy}>Add property</button>
      </div>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">Property</th>
              <th scope="col" className="number">Reserve</th>
              <th scope="col" className="number">At risk</th>
              <th scope="col" className="number">Stressed headroom</th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {properties.map((p) => {
              const open = p.id === openId;
              return (
                <Fragment key={p.id}>
                  <tr className="property-row" onClick={() => setOpenId(open ? '' : p.id)}>
                    <th scope="row">
                      {/* The click bubbles up to the row, so keyboard and mouse share one handler. */}
                      <button className="row-toggle" aria-expanded={open}>
                        <span className="chevron" aria-hidden="true">{open ? '▾' : '▸'}</span>
                        {p.name}
                      </button>
                    </th>
                    <td className="number">{money(p.reserve)}</td>
                    <td className="number">{money(p.atRisk)}</td>
                    <td className="number"><strong>{money(p.headroom)}</strong></td>
                    <td><span className={`status ${p.status.toLowerCase()}`}>{p.status}</span></td>
                  </tr>
                  {open && (
                    <tr className="detail-row">
                      <td colSpan={5}>
                        <ReserveEditor property={p} busy={busy} onSave={onSaveReserve} />
                        <p className="muted">
                          <IssueLink issueKey={p.key} /> What this property loses if a company fails it:
                        </p>
                        <ul>
                          {p.exposures.map((e) => <Exposure key={e.id} exposure={e} tickets={tickets} />)}
                        </ul>
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
