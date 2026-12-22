/**
 * Checks for the JSON stored on Jira issues. Anyone who can edit an issue can
 * change its properties, so nothing read from Jira is trusted blindly.
 */
import { normalizeName } from './matching';
import type { Counterparty, IncidentData, PropertyData, Role, Stamp } from './types';

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const isDollars = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

/** Returns null when the value is not usable, so the caller can report it instead of showing wrong totals. */
export function parsePropertyData(value: unknown): PropertyData | null {
  if (!isRecord(value) || typeof value.name !== 'string' || !isDollars(value.reserve)) return null;
  if (!Array.isArray(value.counterparties)) return null;

  const counterparties: Counterparty[] = [];
  for (const item of value.counterparties as unknown[]) {
    if (!isRecord(item) || typeof item.name !== 'string' || !isDollars(item.exposure)) return null;
    counterparties.push({
      id: String(item.id ?? counterparties.length + 1),
      name: item.name,
      role: item.role === 'tenant' ? 'tenant' : 'vendor',
      exposure: Math.round(item.exposure),
      basis: typeof item.basis === 'string' ? item.basis : '',
    });
  }
  return { v: 1, name: value.name, reserve: Math.round(value.reserve), counterparties };
}

export function parseIncidentData(value: unknown): IncidentData | null {
  if (!isRecord(value)) return null;
  const links: IncidentData['links'] = {};
  for (const [key, link] of Object.entries(isRecord(value.links) ? value.links : {})) {
    if (isRecord(link) && (link.decision === 'confirmed' || link.decision === 'rejected')) {
      links[key] = { decision: link.decision, at: String(link.at ?? '') };
    }
  }
  const mark = value.notARisk;
  return {
    v: 1,
    links,
    notARisk: isRecord(mark) ? { at: String(mark.at ?? '') } : null,
  };
}

export type DecisionAction = 'confirm' | 'reject' | 'undo-link' | 'not-a-risk' | 'undo-not-a-risk';

/** Applies one click to a ticket's saved decisions and returns the new value to store. */
export function applyDecision(
  current: IncidentData | null,
  action: DecisionAction,
  counterpartyKey: string,
  stamp: Stamp,
): IncidentData {
  const links = { ...current?.links };
  let notARisk = current?.notARisk ?? null;
  if (action === 'confirm') links[counterpartyKey] = { decision: 'confirmed', ...stamp };
  if (action === 'reject') links[counterpartyKey] = { decision: 'rejected', ...stamp };
  if (action === 'undo-link') delete links[counterpartyKey];
  if (action === 'not-a-risk') notARisk = stamp;
  if (action === 'undo-not-a-risk') notARisk = null;
  return { v: 1, links, notARisk };
}

/** A property as a person types it. Amounts stay text until they are checked. */
export interface PropertyDraft {
  name: string;
  reserve: string;
  counterparties: { name: string; role: Role; exposure: string; basis: string }[];
}

const MAX_DOLLARS = 1_000_000_000_000;
const MAX_TEXT = 200;
/** Jira stores at most 32,768 characters per issue property. This stays well below that. */
const MAX_COUNTERPARTIES = 50;

/** Reads "60000", "60,000" or "$60,000". Returns null for anything that is not a whole dollar amount. */
export function parseDollars(text: unknown): number | null {
  if (typeof text !== 'string') return null;
  const digits = text.trim().replace(/^\$\s*/, '');
  if (!/^(\d+|\d{1,3}(,\d{3})+)$/.test(digits)) return null;
  const amount = Number(digits.replaceAll(',', ''));
  return amount <= MAX_DOLLARS ? amount : null;
}

/** Checks a new property. The page uses this for instant feedback and the resolver uses it before saving. */
export function checkPropertyDraft(draft: unknown): { data: PropertyData } | { error: string } {
  if (!isRecord(draft) || !Array.isArray(draft.counterparties)) return { error: 'The form could not be read.' };
  const text = (value: unknown) => (typeof value === 'string' ? value.trim().replace(/\s+/g, ' ') : '');

  const name = text(draft.name);
  if (!name) return { error: 'Enter a property name.' };
  if (name.length > MAX_TEXT) return { error: `Keep the property name under ${MAX_TEXT} characters.` };
  const reserve = parseDollars(draft.reserve);
  if (reserve === null) return { error: 'Enter the reserve in whole dollars, for example 60,000.' };

  const rows = draft.counterparties as unknown[];
  if (rows.length === 0) return { error: 'Add at least one contractor or tenant.' };
  if (rows.length > MAX_COUNTERPARTIES) return { error: `Add at most ${MAX_COUNTERPARTIES} contractors and tenants.` };

  const counterparties: Counterparty[] = [];
  for (const [i, row] of rows.entries()) {
    const company = isRecord(row) ? text(row.name) : '';
    // A name such as "LLC" has nothing left to match once legal words are dropped.
    if (!isRecord(row) || !normalizeName(company)) return { error: `Enter a company name in row ${i + 1}.` };
    const basis = text(row.basis);
    if (company.length > MAX_TEXT || basis.length > MAX_TEXT) {
      return { error: `Keep the text for ${company.slice(0, 40)} under ${MAX_TEXT} characters.` };
    }
    const exposure = parseDollars(row.exposure);
    if (exposure === null) return { error: `Enter the exposure for ${company} in whole dollars, for example 38,000.` };
    counterparties.push({ id: `c${i + 1}`, name: company, role: row.role === 'tenant' ? 'tenant' : 'vendor', exposure, basis });
  }
  return { data: { v: 1, name, reserve, counterparties } };
}
