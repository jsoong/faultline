import { useState } from 'react';
import type { FormEvent } from 'react';
import { parseDollars } from '../../../src/core/data';
import type { PropertyResult } from '../../../src/core/types';
import { money } from './format';

/** Resolves to true once the new reserve is saved. `reserve` is the text as typed. */
export type SaveReserve = (propertyId: string, reserve: string) => Promise<boolean>;

interface Props {
  property: PropertyResult;
  busy: boolean;
  onSave: SaveReserve;
}

export function ReserveEditor({ property, busy, onSave }: Props) {
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState('');

  if (text === null) {
    return (
      <p>
        Reserve {money(property.reserve)}{' '}
        <button className="link" disabled={busy} onClick={() => { setError(''); setText(property.reserve.toLocaleString('en-US')); }}>
          Edit reserve
        </button>
      </p>
    );
  }
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (parseDollars(text) === null) {
      setError('Enter the reserve in whole dollars, for example 60,000.');
      return;
    }
    setError('');
    if (await onSave(property.id, text)) setText(null);
  };
  return (
    <form onSubmit={(e) => void submit(e)} onKeyDown={(e) => e.key === 'Escape' && setText(null)}>
      <div className="form-row">
        <label className="field">
          Reserve (US dollars)
          <input value={text} onChange={(e) => setText(e.target.value)} inputMode="numeric" autoFocus />
        </label>
        <button className="primary" type="submit" disabled={busy}>Save</button>
        <button type="button" onClick={() => setText(null)} disabled={busy}>Cancel</button>
      </div>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  );
}
