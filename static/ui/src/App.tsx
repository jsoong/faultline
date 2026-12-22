import { useCallback, useEffect, useState } from 'react';
import type { Api, ScanResult } from '../../../src/core/api';
import type { DecisionAction, PropertyDraft } from '../../../src/core/data';
import { AddProperty } from './AddProperty';
import { call, enableTheme, loadSiteUrl, recentIssueIds, rememberIssues } from './client';
import { DemoMenu, SeedForm } from './Demo';
import { money, plural } from './format';
import { PropertyTable } from './PropertyTable';
import { ReviewCards } from './ReviewCards';
import { TicketList } from './TicketList';

export type Decide = (ticketId: string, action: DecisionAction, counterpartyKey?: string) => void;

function Summary({ scan }: { scan: ScanResult }) {
  const { totals, counts, properties } = scan.analysis;
  const parts = [
    counts.Deficit > 0 && `${counts.Deficit} in Deficit`,
    counts.Exposed > 0 && `${counts.Exposed} Exposed`,
    counts.Clear > 0 && `${counts.Clear} Clear`,
  ].filter(Boolean);
  return (
    <p className="summary" aria-live="polite">
      <strong>{money(totals.atRisk)}</strong> is at risk against {money(totals.reserve)} in reserves across{' '}
      {plural(properties.length, 'property', 'properties')}: {parts.join(', ')}.
    </p>
  );
}

function WorstCase({ scan }: { scan: ScanResult }) {
  const worst = scan.analysis.worstCase;
  if (!worst) return null;
  return (
    <section className="callout" aria-label="Worst case">
      <h2>Worst case from here: {worst.counterpartyName}</h2>
      <p>
        If {worst.counterpartyName} ran into trouble, {money(worst.stake)} would be at stake across{' '}
        {plural(worst.propertyCount, 'property', 'properties')}
        {worst.newDeficits > 0
          ? `, pushing ${plural(worst.newDeficits, 'property', 'properties')} into Deficit.`
          : '. No other property would go into Deficit.'}
      </p>
    </section>
  );
}

export function App() {
  const [scan, setScan] = useState<ScanResult | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [adding, setAdding] = useState(false);

  /** Runs a job, then rescans. Buttons stay disabled until both are finished. Resolves to true on success. */
  const run = useCallback(async (job?: () => Promise<{ issueIds: string[] }>) => {
    const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));
    let problem = '';
    setBusy(true);
    setError('');
    try {
      if (job) rememberIssues((await job()).issueIds);
    } catch (e) {
      // Keep going: a job can fail halfway, and the page must show what Jira holds now.
      problem = messageOf(e);
    }
    try {
      setScan(await call('scan', { recentIds: recentIssueIds() }));
    } catch (e) {
      problem ||= messageOf(e);
    }
    setError(problem);
    setBusy(false);
    return problem === '';
  }, []);

  useEffect(() => {
    void enableTheme();
    // Links need the site address, so it is loaded before the first results are shown.
    void loadSiteUrl().then(() => run());
  }, [run]);

  const decide: Decide = (ticketId, action, counterpartyKey = '') =>
    void run(() => call('decide', { ticketId, action, counterpartyKey } satisfies Api['decide']['input']));
  const seed = (projectId: string) => void run(() => call('seed', { projectId }));
  const reset = () => void run(() => call('reset', {}));

  const addProperty = (projectId: string, draft: PropertyDraft) => run(() => call('addProperty', { projectId, draft }));
  const saveReserve = (propertyId: string, reserve: string) => run(() => call('setReserve', { propertyId, reserve }));

  const empty = scan !== null && scan.analysis.properties.length === 0;

  return (
    <main aria-busy={busy}>
      <header className="page-header">
        <h1>Faultline</h1>
        <div className="actions">
          {busy && scan && <span className="muted" role="status">Working…</span>}
          <button onClick={() => void run()} disabled={busy}>Rescan</button>
          {scan && <DemoMenu hasDemo={scan.hasDemo} canSeed={!empty} busy={busy} onSeed={seed} onReset={reset} />}
        </div>
      </header>

      {error && (
        <div className="error" role="alert">
          <p>{error}</p>
          <button onClick={() => void run()} disabled={busy}>Retry</button>
        </div>
      )}
      {!scan && busy && <p className="loading" role="status">Reading Jira tickets…</p>}

      {scan && scan.unreadable.length > 0 && (
        <p className="error">
          Left out of the totals because their Faultline data could not be read: {scan.unreadable.join(', ')}.
        </p>
      )}

      {empty && (
        <section className="empty">
          <p>No properties yet. Seed a demo portfolio of 4 properties and 6 tickets to see how Faultline works.</p>
          {!scan.hasDemo && <SeedForm busy={busy} onSeed={seed} />}
          {!adding && (
            <p className="own-property">
              Ready to use your own data?{' '}
              <button className="link" disabled={busy} onClick={() => setAdding(true)}>Add a property</button>
            </p>
          )}
          {adding && <AddProperty busy={busy} onAdd={addProperty} onClose={() => setAdding(false)} />}
        </section>
      )}

      {scan && !empty && (
        <>
          <Summary scan={scan} />
          <WorstCase scan={scan} />
          <ReviewCards items={scan.analysis.review} busy={busy} decide={decide} />
          <PropertyTable
            properties={scan.analysis.properties}
            tickets={scan.analysis.tickets}
            busy={busy}
            onSaveReserve={saveReserve}
            onAddProperty={() => setAdding(true)}
          />
          {adding && <AddProperty busy={busy} onAdd={addProperty} onClose={() => setAdding(false)} />}
          <TicketList tickets={scan.analysis.tickets} busy={busy} decide={decide} />
        </>
      )}

      {scan && (
        <footer>
          Scanned {plural(scan.scanned, 'open ticket')} updated in the last 365 days, up to a limit of 500.
          {scan.capped && ' Older tickets were left out because the limit was reached.'}
        </footer>
      )}
    </main>
  );
}
