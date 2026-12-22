import { useState } from 'react';
import type { FormEvent } from 'react';
import { checkPropertyDraft } from '../../../src/core/data';
import type { PropertyDraft } from '../../../src/core/data';
import { ProjectSelect } from './ProjectSelect';

type Row = PropertyDraft['counterparties'][number];
const emptyRow = (): Row => ({ name: '', role: 'vendor', exposure: '', basis: '' });

interface Props {
  busy: boolean;
  /** Resolves to true once the property is saved. */
  onAdd: (projectId: string, draft: PropertyDraft) => Promise<boolean>;
  onClose: () => void;
}

export function AddProperty({ busy, onAdd, onClose }: Props) {
  const [projectId, setProjectId] = useState('');
  const [name, setName] = useState('');
  const [reserve, setReserve] = useState('');
  const [rows, setRows] = useState<Row[]>([emptyRow()]);
  const [error, setError] = useState('');

  const change = (index: number, part: Partial<Row>) =>
    setRows(rows.map((row, i) => (i === index ? { ...row, ...part } : row)));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const draft: PropertyDraft = { name, reserve, counterparties: rows };
    const checked = checkPropertyDraft(draft);
    setError('error' in checked ? checked.error : '');
    // When saving fails, the form stays open with everything still filled in.
    if ('data' in checked && (await onAdd(projectId, draft))) onClose();
  };

  return (
    <form className="card add-property" onSubmit={(e) => void submit(e)} aria-label="Add property">
      <h3>Add property</h3>
      <div className="form-row">
        <label className="field grow">
          Property name
          <input value={name} onChange={(e) => setName(e.target.value)} autoFocus />
        </label>
        <label className="field">
          Reserve (US dollars)
          <input value={reserve} onChange={(e) => setReserve(e.target.value)} inputMode="numeric" placeholder="60,000" />
        </label>
        <ProjectSelect label="Jira project" value={projectId} onChange={setProjectId} disabled={busy} />
      </div>

      <fieldset>
        <legend>Contractors and tenants</legend>
        <p className="muted">Exposure is what this property would lose if the company failed it.</p>
        {rows.map((row, i) => (
          <div className="form-row" key={i} role="group" aria-label={`Company ${i + 1}`}>
            <label className="field grow">
              Company
              <input value={row.name} onChange={(e) => change(i, { name: e.target.value })} />
            </label>
            <label className="field">
              Role
              <select value={row.role} onChange={(e) => change(i, { role: e.target.value as Row['role'] })}>
                <option value="vendor">Vendor</option>
                <option value="tenant">Tenant</option>
              </select>
            </label>
            <label className="field">
              Exposure
              <input value={row.exposure} onChange={(e) => change(i, { exposure: e.target.value })} inputMode="numeric" placeholder="38,000" />
            </label>
            <label className="field grow">
              Basis (optional)
              <input value={row.basis} onChange={(e) => change(i, { basis: e.target.value })} placeholder="3 months rent" />
            </label>
            {rows.length > 1 && (
              <button type="button" aria-label={`Remove company ${i + 1}`} onClick={() => setRows(rows.filter((_, j) => j !== i))}>
                Remove
              </button>
            )}
          </div>
        ))}
        <button type="button" onClick={() => setRows([...rows, emptyRow()])}>Add another company</button>
      </fieldset>

      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        <button className="primary" type="submit" disabled={busy || !projectId}>Save property</button>
        <button type="button" onClick={onClose} disabled={busy}>Cancel</button>
      </div>
    </form>
  );
}
