/** Shapes shared by the core, the resolver and the page. */

export type Role = 'vendor' | 'tenant';

/** One declared exposure: what a property stands to lose if this company fails it. */
export interface Counterparty {
  id: string;
  name: string;
  role: Role;
  exposure: number;
  basis: string;
}

/** Value of the `faultline_property` issue property. */
export interface PropertyData {
  v: 1;
  name: string;
  reserve: number;
  counterparties: Counterparty[];
}

/** When a decision was made. Who made it is deliberately not stored. */
export interface Stamp {
  at: string;
}

export type Decision = 'confirmed' | 'rejected';

/** Value of the `faultline_incident` issue property. `links` is keyed by normalized company name. */
export interface IncidentData {
  v: 1;
  links: Record<string, { decision: Decision } & Stamp>;
  notARisk: null | Stamp;
}

export interface PropertyIssue {
  id: string;
  key: string;
  data: PropertyData;
}

export interface Ticket {
  id: string;
  key: string;
  summary: string;
  /** Plain text, already flattened from Atlassian Document Format. */
  description: string;
  done: boolean;
  incident: IncidentData | null;
}

export type Status = 'Clear' | 'Exposed' | 'Deficit';

/** How a ticket's mention of a company currently stands. */
export type LinkState = 'exact' | 'confirmed' | 'rejected' | 'needs-review';

export interface TicketLink {
  counterpartyKey: string;
  counterpartyName: string;
  /** The words as they were typed in the ticket. */
  matchedText: string;
  state: LinkState;
}

export type TicketReason = 'at-risk' | 'needs-review' | 'mention' | 'not-a-risk' | 'rejected' | 'ignored';

export interface TicketResult {
  id: string;
  key: string;
  summary: string;
  /** The line of the ticket that explains the result. */
  quote: string;
  troubleWords: string[];
  links: TicketLink[];
  notARisk: boolean;
  reason: TicketReason;
}

export interface ExposureResult extends Counterparty {
  key: string;
  inTrouble: boolean;
  /** Keys of the tickets that put this company in trouble. */
  ticketKeys: string[];
}

export interface PropertyResult {
  id: string;
  key: string;
  name: string;
  reserve: number;
  atRisk: number;
  headroom: number;
  status: Status;
  exposures: ExposureResult[];
}

export interface ReviewItem {
  ticketId: string;
  ticketKey: string;
  summary: string;
  quote: string;
  matchedText: string;
  counterpartyKey: string;
  counterpartyName: string;
  troubleWords: string[];
  /** Extra dollars at risk if a person clicks Confirm. */
  addedRisk: number;
}

export interface WorstCase {
  counterpartyKey: string;
  counterpartyName: string;
  propertyCount: number;
  stake: number;
  newDeficits: number;
}

export interface Analysis {
  totals: { reserve: number; atRisk: number };
  counts: Record<Status, number>;
  properties: PropertyResult[];
  tickets: TicketResult[];
  review: ReviewItem[];
  worstCase: WorstCase | null;
}
