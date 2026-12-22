/**
 * Checks for the JSON stored on Jira issues. Anyone who can edit an issue can
 * change its properties, so nothing read from Jira is trusted blindly.
 */
import type { Counterparty, IncidentData, PropertyData } from './types';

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
      links[key] = { decision: link.decision, by: String(link.by ?? ''), at: String(link.at ?? '') };
    }
  }
  const mark = value.notARisk;
  return {
    v: 1,
    links,
    notARisk: isRecord(mark) ? { by: String(mark.by ?? ''), at: String(mark.at ?? '') } : null,
  };
}

export type DecisionAction = 'confirm' | 'reject' | 'undo-link' | 'not-a-risk' | 'undo-not-a-risk';

/** Applies one click to a ticket's saved decisions and returns the new value to store. */
export function applyDecision(
  current: IncidentData | null,
  action: DecisionAction,
  counterpartyKey: string,
  stamp: { by: string; at: string },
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
