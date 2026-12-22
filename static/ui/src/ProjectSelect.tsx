import { useEffect, useState } from 'react';
import type { SeedOptions } from '../../../src/core/api';
import { call } from './client';

interface Props {
  label: string;
  value: string;
  onChange: (projectId: string) => void;
  disabled: boolean;
}

/** Project picker. It starts on the first project where Faultline can create its issues. */
export function ProjectSelect({ label, value, onChange, disabled }: Props) {
  const [options, setOptions] = useState<SeedOptions | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    call('seedOptions', {})
      .then((found) => {
        setOptions(found);
        onChange(found.suggestedId ?? found.projects[0]?.id ?? '');
      })
      .catch((e: Error) => setError(e.message));
    // Load once, when the picker appears.
  }, []);

  if (error) return <p className="error" role="alert">{error}</p>;
  if (options?.projects.length === 0) {
    return <p>You need permission to create issues in at least one Jira project.</p>;
  }
  return (
    <label className="field project">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled || !options}>
        {!options && <option>Finding projects…</option>}
        {options?.projects.map((p) => (
          <option key={p.id} value={p.id}>{p.name} ({p.key})</option>
        ))}
      </select>
    </label>
  );
}
