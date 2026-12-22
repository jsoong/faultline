import { useState } from 'react';
import { ProjectSelect } from './ProjectSelect';

interface SeedFormProps {
  busy: boolean;
  onSeed: (projectId: string) => void;
}

export function SeedForm({ busy, onSeed }: SeedFormProps) {
  const [projectId, setProjectId] = useState('');
  return (
    <div className="seed-form">
      <ProjectSelect label="Create the demo issues in" value={projectId} onChange={setProjectId} disabled={busy} />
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
