import { describe, expect, it } from 'vitest';
import { adfToText } from './adf';
import { analyze } from './analyze';
import { applyDecision, checkPropertyDraft, parseDollars, parseIncidentData, parsePropertyData } from './data';
import { DEMO_PROPERTIES, DEMO_TICKETS } from './demo';
import { compareNames, findNames, normalizeName } from './matching';
import { findTroubleWords } from './trouble';
import type { PropertyIssue, Ticket } from './types';

const properties: PropertyIssue[] = DEMO_PROPERTIES.map((data, i) => ({ id: `${i + 1}`, key: `OPS-${i + 1}`, data }));
const ticket = (n: number, summary: string, extra: Partial<Ticket> = {}): Ticket => ({
  id: `${n}`,
  key: `OPS-${n}`,
  summary,
  description: '',
  done: false,
  incident: null,
  ...extra,
});
const seeded = DEMO_TICKETS.map((summary, i) => ticket(i + 5, summary));
const stamp = { at: '2026-12-22T12:00:00Z' };
const corbelMech = 'Corbel Mech halted roof work, lien filed';
const headrooms = (tickets: Ticket[]) =>
  Object.fromEntries(analyze(properties, tickets).properties.map((p) => [p.name, [p.headroom, p.status]]));

describe('company names', () => {
  it.each([
    ['CORBEL MECHANICAL, L.L.C.', 'Corbel Mechanical LLC', 'exact'],
    ['Mallow & Reed Cafe', 'Mallow and Reed Cafe', 'exact'],
    ['Corbel Mech', 'Corbel Mechanical', 'possible'],
    ['Corbel Mchanical', 'Corbel Mechanical', 'possible'],
    ['Brambleridge Roofing', 'Bramble Ridge Roofing Co', 'possible'],
    ['Corbel Medical Group', 'Corbel Mechanical', 'none'],
    ['Bramble Ridge Plumbing', 'Bramble Ridge Roofing', 'none'],
    ['Harbor flooding', 'Harbor Flooring', 'none'],
    ['Corbel Healing', 'Corbel Heating', 'none'],
    ['Summit Electronic', 'Summit Electric', 'none'],
    ['Corbel main', 'Corbel Maintenance', 'none'],
    ['Corbel Medical', 'Corbel Medical Group', 'possible'],
    ['Bright', 'Brightwater', 'none'], // One-word names never match by prefix.
    ['Brightwatr', 'Brightwater', 'possible'],
  ])('%s / %s is %s', (a, b, expected) => {
    expect(compareNames(a, b)).toBe(expected);
    // The same answer must come out when the name sits inside a sentence.
    const found = findNames(`Call from ${a} about invoice 12`, [normalizeName(b)]);
    expect(found[0]?.kind ?? 'none').toBe(expected);
  });

  it('normalizes accents, punctuation, a leading "the" and legal words', () => {
    expect(normalizeName("The Café-Bar/O'Neil & Co., Ltd.")).toBe('cafe bar oneil and');
  });

  it('keeps the words as typed', () => {
    expect(findNames('Spoke to CORBEL  Mech. today', ['corbel mechanical'])[0].matchedText).toBe('CORBEL  Mech');
  });

  it('keeps an exact match over a possible one on the same words', () => {
    expect(findNames('Corbel Medical Group called', ['corbel medical group', 'corbel medicel'])).toEqual([
      { key: 'corbel medical group', kind: 'exact', matchedText: 'Corbel Medical Group' },
    ]);
  });

  it('does not join a name across two lines', () => {
    expect(findNames('Invoice from Corbel\nMechanical room is locked', ['corbel mechanical'])).toEqual([]);
  });
});

describe('trouble words', () => {
  it.each([
    ['Crew walked  off the site, invoice past due', ['walked off', 'past due']],
    ['STOP-WORK order', ['stop-work']],
    ['Lien waiver received, no delay, no dispute', []],
    ['Lien waivers received', []],
    ['Lien waiver received but a lien was filed', ['lien']],
    ['Unstoppable defaults', []],
    ['Non-payment', ['non-payment']],
  ])('%s', (text, expected) => expect(findTroubleWords(text)).toEqual(expected));
});

describe('stored data', () => {
  it('flattens descriptions and accepts null', () => {
    const paragraph = (...content: object[]) => ({ type: 'paragraph', content });
    const doc = {
      type: 'doc',
      content: [
        paragraph({ type: 'text', text: 'Corbel ' }, { type: 'text', text: 'Mech' }),
        paragraph({ type: 'text', text: 'halted' }),
      ],
    };
    expect(adfToText(doc)).toBe('Corbel Mech\nhalted');
    expect(adfToText(null)).toBe('');
  });

  it('refuses unusable values', () => {
    expect(parsePropertyData({ name: 'X', reserve: 'lots', counterparties: [] })).toBeNull();
    expect(parsePropertyData(DEMO_PROPERTIES[0])).toEqual(DEMO_PROPERTIES[0]);
    expect(parseIncidentData({ links: { a: { decision: 'maybe' } } })).toEqual({ v: 1, links: {}, notARisk: null });
  });
});

describe('typed input', () => {
  it.each([
    ['60000', 60000], ['60,000', 60000], [' $1,250,000 ', 1250000], ['0', 0],
    ['', null], ['60k', null], ['6,00', null], ['-5', null], ['12.50', null], ['1e5', null], [60000, null],
  ])('reads %j as %j', (text, expected) => expect(parseDollars(text)).toBe(expected));

  it('accepts a complete property and explains what is missing from others', () => {
    const row = { name: ' Harbor  Flooring LLC ', role: 'tenant' as const, exposure: '$9,000', basis: '' };
    const draft = { name: 'Pier 4', reserve: '20,000', counterparties: [row] };
    expect(checkPropertyDraft(draft)).toEqual({
      data: {
        v: 1, name: 'Pier 4', reserve: 20000,
        counterparties: [{ id: 'c1', name: 'Harbor Flooring LLC', role: 'tenant', exposure: 9000, basis: '' }],
      },
    });
    const errorFor = (change: object) => (checkPropertyDraft({ ...draft, ...change }) as { error: string }).error;
    expect(errorFor({ name: ' ' })).toContain('property name');
    expect(errorFor({ reserve: 'lots' })).toContain('reserve');
    expect(errorFor({ counterparties: [] })).toContain('at least one');
    expect(errorFor({ counterparties: [{ ...row, name: 'LLC' }] })).toContain('row 1');
    expect(errorFor({ counterparties: [{ ...row, exposure: '' }] })).toContain('exposure');
    expect(checkPropertyDraft(null)).toHaveProperty('error');
  });
});

describe('demo portfolio', () => {
  it('matches the expected numbers after Seed', () => {
    const result = analyze(properties, seeded);
    expect(result.totals).toEqual({ reserve: 235000, atRisk: 45000 });
    expect(result.counts).toEqual({ Clear: 2, Exposed: 2, Deficit: 0 });
    expect(headrooms(seeded)).toEqual({
      'Wrenwood Court Apartments': [60000, 'Clear'],
      'Larkspur Plaza': [58000, 'Exposed'],
      'Fellstone Lofts': [40000, 'Clear'],
      'Thistlebank Row Offices': [32000, 'Exposed'],
    });
    expect(result.worstCase).toEqual({
      counterpartyKey: 'corbel mechanical',
      counterpartyName: 'Corbel Mechanical',
      propertyCount: 3,
      stake: 162000,
      newDeficits: 2,
    });
    expect(result.review).toEqual([]);
    expect(result.tickets.map((t) => t.reason)).toEqual([
      'at-risk', 'mention', 'mention', 'mention', 'ignored', 'ignored',
    ]);
  });

  it('changes nothing until the possible match is confirmed', () => {
    const result = analyze(properties, [...seeded, ticket(20, corbelMech)]);
    expect(result.totals.atRisk).toBe(45000);
    expect(result.review).toHaveLength(1);
    expect(result.review[0]).toMatchObject({
      matchedText: 'Corbel Mech',
      counterpartyName: 'Corbel Mechanical',
      troubleWords: ['halted', 'lien'],
      addedRisk: 162000,
    });
  });

  it('matches the expected numbers after Confirm', () => {
    const incident = applyDecision(null, 'confirm', 'corbel mechanical', stamp);
    const tickets = [...seeded, ticket(20, corbelMech, { incident })];
    expect(analyze(properties, tickets).totals).toEqual({ reserve: 235000, atRisk: 207000 });
    expect(headrooms(tickets)).toEqual({
      'Wrenwood Court Apartments': [-12000, 'Deficit'],
      'Larkspur Plaza': [20000, 'Exposed'],
      'Fellstone Lofts': [-12000, 'Deficit'],
      'Thistlebank Row Offices': [32000, 'Exposed'],
    });
  });

  it('counts a company once, and respects Not the same, Not a risk, Undo and closed tickets', () => {
    const confirmed = applyDecision(null, 'confirm', 'corbel mechanical', stamp);
    const atRisk = (...extra: Ticket[]) => analyze(properties, [...seeded, ...extra]).totals.atRisk;
    expect(atRisk(ticket(20, corbelMech, { incident: confirmed }), ticket(21, 'Corbel Mechanical in default'))).toBe(207000);
    expect(atRisk(ticket(20, corbelMech, { incident: applyDecision(null, 'reject', 'corbel mechanical', stamp) }))).toBe(45000);
    const dismissed = applyDecision(confirmed, 'not-a-risk', '', stamp);
    expect(atRisk(ticket(20, corbelMech, { incident: dismissed }))).toBe(45000);
    expect(atRisk(ticket(20, corbelMech, { incident: applyDecision(dismissed, 'undo-not-a-risk', '', stamp) }))).toBe(207000);
    expect(atRisk(ticket(20, corbelMech, { incident: applyDecision(confirmed, 'undo-link', 'corbel mechanical', stamp) }))).toBe(45000);
    expect(atRisk(ticket(20, corbelMech, { incident: confirmed, done: true }))).toBe(45000);
  });
});
