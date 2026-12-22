/** Shapes a scan for the Rovo agent: only finished numbers, so the agent never has to calculate. */
import { statusOf } from './analyze';
import type { ScanResult } from './api';
import { compareNames, normalizeName } from './matching';
import type { TicketLink, TicketResult } from './types';

const isCounted = (link: TicketLink) => link.state === 'exact' || link.state === 'confirmed';

function coverage(scan: ScanResult) {
  return {
    currency: 'USD',
    openTicketsScanned: scan.scanned,
    olderTicketsLeftOut: scan.capped,
    propertiesLeftOutBecauseUnreadable: scan.unreadable,
  };
}

const ticketFacts = (t: TicketResult) => ({ issueKey: t.key, summary: t.summary, troubleWords: t.troubleWords });

export function portfolioReport(scan: ScanResult) {
  const { totals, counts, properties, tickets, review, worstCase } = scan.analysis;
  return {
    ...coverage(scan),
    totalReserves: totals.reserve,
    totalAtRisk: totals.atRisk,
    propertiesByStatus: counts,
    properties: properties.map((p) => ({
      issueKey: p.key,
      name: p.name,
      reserve: p.reserve,
      atRisk: p.atRisk,
      stressedHeadroom: p.headroom,
      status: p.status,
      companiesInTrouble: p.exposures
        .filter((e) => e.inTrouble)
        .map((e) => ({ name: e.name, exposure: e.exposure, ticketKeys: e.ticketKeys })),
    })),
    ticketsThatCount: tickets
      .filter((t) => t.reason === 'at-risk')
      .map((t) => ({ ...ticketFacts(t), companies: t.links.filter(isCounted).map((l) => l.counterpartyName) })),
    possibleMatchesNotCounted: review.map((r) => ({
      issueKey: r.ticketKey,
      summary: r.summary,
      wordsInTicket: r.matchedText,
      possibleCompany: r.counterpartyName,
      wouldAddAtRisk: r.addedRisk,
    })),
    worstCase: worstCase && {
      company: worstCase.counterpartyName,
      totalStake: worstCase.stake,
      properties: worstCase.propertyCount,
      morePropertiesIntoDeficit: worstCase.newDeficits,
    },
  };
}

export function counterpartyReport(scan: ScanResult, requestedName: string) {
  const { properties, tickets } = scan.analysis;
  const names = new Map(properties.flatMap((p) => p.exposures.map((e) => [e.key, e.name] as const)));
  const requestedKey = normalizeName(requestedName);
  const matches = names.has(requestedKey)
    ? [requestedKey]
    : [...names.keys()].filter((key) => compareNames(requestedName, key) !== 'none');

  // Guessing between companies could report the wrong money, so the agent is told to ask instead.
  if (matches.length !== 1) {
    return {
      found: false,
      message:
        matches.length === 0
          ? 'No company in the portfolio has that name. Ask which of the known companies was meant.'
          : 'More than one company could be meant. Ask which one.',
      knownCompanies: (matches.length > 1 ? matches : [...names.keys()]).map((key) => names.get(key)),
    };
  }

  const [key] = matches;
  const rows = properties.flatMap((p) => {
    const exposures = p.exposures.filter((e) => e.key === key);
    if (exposures.length === 0) return [];
    const exposure = exposures.reduce((total, e) => total + e.exposure, 0);
    // Exposure to a company in trouble is already part of atRisk.
    const extra = exposures[0].inTrouble ? 0 : exposure;
    return [{
      issueKey: p.key,
      property: p.name,
      exposure,
      basis: exposures.map((e) => e.basis).filter(Boolean),
      reserve: p.reserve,
      headroomNow: p.headroom,
      statusNow: p.status,
      headroomIfThisCompanyIsInTrouble: p.headroom - extra,
      statusIfThisCompanyIsInTrouble: statusOf(p.atRisk + extra, p.headroom - extra),
    }];
  });
  const mentions = tickets.flatMap((t) => {
    const link = t.links.find((l) => l.counterpartyKey === key && l.state !== 'rejected');
    return link ? [{ ticket: t, link }] : [];
  });
  return {
    ...coverage(scan),
    found: true,
    company: names.get(key),
    nameMatch: key === requestedKey ? 'exact' : 'possible',
    inTrouble: properties.some((p) => p.exposures.some((e) => e.key === key && e.inTrouble)),
    totalStake: rows.reduce((total, row) => total + row.exposure, 0),
    properties: rows,
    tickets: mentions.map(({ ticket, link }) => ({
      ...ticketFacts(ticket),
      wordsInTicket: link.matchedText,
      standing: ticket.notARisk
        ? 'marked not a risk'
        : !isCounted(link)
          ? 'possible match, not counted'
          : ticket.troubleWords.length > 0
            ? 'counts as trouble'
            : 'mention, no trouble signal',
    })),
  };
}
