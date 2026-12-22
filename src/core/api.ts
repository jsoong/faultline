/** What the page and the resolver say to each other. */
import type { DecisionAction, PropertyDraft } from './data';
import type { Analysis } from './types';

export interface ScanResult {
  analysis: Analysis;
  /** Tickets read in this scan, and whether older ones were left out by the cap. */
  scanned: number;
  capped: boolean;
  /** Property issues whose stored data could not be read. */
  unreadable: string[];
  /** True while any seeded issue exists. */
  hasDemo: boolean;
}

export interface ProjectOption {
  id: string;
  key: string;
  name: string;
}

export interface SeedOptions {
  projects: ProjectOption[];
  suggestedId: string | null;
}

/** Every resolver function: its input and its output. */
export interface Api {
  scan: { input: { recentIds: string[] }; output: ScanResult };
  seedOptions: { input: Record<string, never>; output: SeedOptions };
  seed: { input: { projectId: string }; output: { issueIds: string[] } };
  addProperty: { input: { projectId: string; draft: PropertyDraft }; output: { issueIds: string[] } };
  /** `reserve` is the text as typed, for example "60,000". */
  setReserve: { input: { propertyId: string; reserve: string }; output: { issueIds: string[] } };
  reset: { input: Record<string, never>; output: { issueIds: string[] } };
  decide: {
    input: { ticketId: string; action: DecisionAction; counterpartyKey: string };
    output: { issueIds: string[] };
  };
}

/** Expected failures come back as text, so the page can show Jira's own words. */
export type Reply<T> = { ok: true; value: T } | { ok: false; error: string };
