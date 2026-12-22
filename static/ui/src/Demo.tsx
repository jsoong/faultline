import { useEffect, useState } from 'react';
import type { SeedOptions } from '../../../src/core/api';
import { call } from './client';

interface SeedFormProps {
  busy: boolean;
  onSeed: (projectId: string) => void;
}

/** Project picker and Seed button. It suggests the first project that can hold the demo. */
export function SeedForm({ busy, onSeed }: SeedFormProps) {
  const [options, setOptions] = useState<SeedOptions | null>(null);
  const [projectId, setProjectId] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    call('seedOptions', {})
      .then((found) => {
        setOptions(found);
        setProjectId(found.suggestedId ?? found.projects[0]?.id ?? '');
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  if (error) return <p className="error" role="alert">{error}</p>;
  if (options?.projects.length === 0) {
    return <p>You need permission to create issues in at least one Jira project to seed the demo.</p>;
  }
  return (
    <div className="seed-form">
      <label>
        Create the demo issues in{' '}
        <select value={projectId} onChange={(e) => setProjectId(e.target.value)} disabled={busy || !options}>
          {!options && <option>Finding projects…</option>}
          {options?.projects.map((p) => (
            <option key={p.id} value={p.id}>{p.name} ({p.key})</option>
          ))}
        </select>
      </label>
      <button className="primary" onClick={() => onSeed(projectId)} disabled={busy || !projectId}>
        Seed demo portfolio
      </button>
    </div>
  );
}

interface DemoMenuProps extends SeedFormProps {
  hasDemo: boolean;
  /** False on an empty page, which already shows the Seed button. */
  canSeed: boolean;
  onReset: () => void;
}

export function DemoMenu({ hasDemo, canSeed, busy, onSeed, onReset }: DemoMenuProps) {
  const [open, setOpen] = useState(false);
  if (!hasDemo && !canSeed) return null;
  return (
    <div className="menu" onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}>
      <button aria-expanded={open} onClick={() => setOpen(!open)}>Demo</button>
      {open && (
        <div className="menu-panel">
          {hasDemo ? (
            <>
              <p>Reset deletes every issue labelled faultline-demo. Your other tickets are not touched.</p>
              <div className="actions">
                <button className="danger" disabled={busy} onClick={() => { setOpen(false); onReset(); }}>
                  Delete demo issues
                </button>
                <button onClick={() => setOpen(false)}>Cancel</button>
              </div>
            </>
          ) : (
            <SeedForm busy={busy} onSeed={(id) => { setOpen(false); onSeed(id); }} />
          )}
        </div>
      )}
    </div>
  );
}
