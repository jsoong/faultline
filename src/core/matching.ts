/**
 * Company-name matching. Deliberately rule-based, so every result can be
 * explained to the person looking at it.
 */

export type MatchKind = 'exact' | 'possible' | 'none';

const LEGAL_WORDS = new Set(
  'llc inc incorporated corp corporation co company ltd limited lp llp pllc plc'.split(' '),
);

const ABBREVIATIONS = new Set(
  (
    'mech/mechanical elec/electrical maint/maintenance mgmt/management svc/services svcs/services ' +
    'const/construction constr/construction plbg/plumbing rfg/roofing med/medical grp/group ' +
    'dent/dental assoc/associates'
  ).split(' '),
);

/** Ordinary ticket words that sit one letter away from trade names ("flooding" and "flooring"). */
const GUARDED = new Set(
  'flooding healing clearing paying seating wiping packing cooking grazing leading main red'.split(' '),
);

const OPTIONAL_LAST_WORDS = new Set('group services solutions holdings associates partners'.split(' '));

/** A normalized word plus where it came from, so the original wording can be shown. */
export interface Token {
  word: string;
  start: number;
  end: number;
}

/** Splits text into normalized words, leaving out legal words such as LLC. */
export function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  // A word is letters, digits and combining accents, with "." and "'" allowed inside (L.L.C.).
  // Everything else separates words, except "&", which is a word of its own.
  for (const match of text.matchAll(/&|[\p{L}\p{N}\p{M}.'’]+/gu)) {
    const word =
      match[0] === '&'
        ? 'and'
        : match[0]
            .normalize('NFD')
            .replace(/[\p{M}.'’]/gu, '')
            .toLowerCase();
    if (word === '' || LEGAL_WORDS.has(word)) continue;
    tokens.push({ word, start: match.index, end: match.index + match[0].length });
  }
  return tokens;
}

/** The normalized words of a company name. */
export function nameWords(name: string): string[] {
  const words = tokenize(name).map((token) => token.word);
  return words.length > 1 && words[0] === 'the' ? words.slice(1) : words;
}

/** The normalized name. Two spellings with the same key are treated as the same company. */
export function normalizeName(name: string): string {
  return nameWords(name).join(' ');
}

/** Levenshtein distance: how many single-letter edits turn `a` into `b`. */
export function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const current = [i];
    for (let j = 1; j <= b.length; j++) {
      current[j] = Math.min(
        previous[j] + 1,
        current[j - 1] + 1,
        previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[b.length];
}

function isTypo(ticketWord: string, nameWord: string): boolean {
  if (GUARDED.has(ticketWord) || ticketWord[0] !== nameWord[0]) return false;
  const shorter = Math.min(ticketWord.length, nameWord.length);
  const allowed = shorter >= 9 ? 2 : shorter >= 5 ? 1 : 0;
  if (Math.abs(ticketWord.length - nameWord.length) > allowed) return false;
  return allowed > 0 && editDistance(ticketWord, nameWord) <= allowed;
}

function isAbbreviation(ticketWord: string, nameWord: string): boolean {
  if (ABBREVIATIONS.has(`${ticketWord}/${nameWord}`) || ABBREVIATIONS.has(`${nameWord}/${ticketWord}`)) {
    return true;
  }
  if (GUARDED.has(ticketWord) || Math.min(ticketWord.length, nameWord.length) < 4) return false;
  return nameWord.startsWith(ticketWord) || ticketWord.startsWith(nameWord);
}

function withoutOptionalLastWord(words: string[]): string | null {
  return words.length >= 3 && OPTIONAL_LAST_WORDS.has(words[words.length - 1])
    ? words.slice(0, -1).join(' ')
    : null;
}

/** Compares normalized words from a ticket with the normalized words of a company name. */
export function compareWords(ticket: string[], name: string[]): MatchKind {
  if (ticket.length === 0 || name.length === 0) return 'none';
  if (ticket.length === name.length && ticket.every((word, i) => word === name[i])) return 'exact';

  // One-word names are too easy to hit by accident, so only a typo is allowed.
  if (name.length === 1) return ticket.length === 1 && isTypo(ticket[0], name[0]) ? 'possible' : 'none';

  if (
    ticket.length === name.length &&
    ticket.every((word, i) => word === name[i] || isAbbreviation(word, name[i]) || isTypo(word, name[i]))
  ) {
    return 'possible';
  }
  if (ticket.join('') === name.join('')) return 'possible';
  if (withoutOptionalLastWord(ticket) === name.join(' ')) return 'possible';
  if (withoutOptionalLastWord(name) === ticket.join(' ')) return 'possible';
  return 'none';
}

/** Compares two whole names, for example "Corbel Mech" and "Corbel Mechanical". */
export function compareNames(ticketName: string, counterpartyName: string): MatchKind {
  return compareWords(nameWords(ticketName), nameWords(counterpartyName));
}

export interface NameMatch {
  key: string;
  kind: 'exact' | 'possible';
  matchedText: string;
}

interface Candidate extends NameMatch {
  line: number;
  start: number;
  end: number;
}

const length = (c: Candidate) => c.end - c.start;
const overlaps = (a: Candidate, b: Candidate) => a.line === b.line && a.start < b.end && b.start < a.end;

/**
 * Finds every known company named in a ticket.
 * Each line is scanned separately, so a name never spans the end of one paragraph and the start of the next.
 */
export function findNames(text: string, counterpartyKeys: string[]): NameMatch[] {
  const names = counterpartyKeys.map((key) => ({ key, words: key.split(' ') }));
  const candidates: Candidate[] = [];

  text.split('\n').forEach((lineText, line) => {
    const tokens = tokenize(lineText);
    const words = tokens.map((token) => token.word);
    for (const { key, words: name } of names) {
      for (let from = 0; from < words.length; from++) {
        // Every rule needs the same first letter, so most positions can be skipped cheaply.
        if (words[from][0] !== name[0][0]) continue;
        // Two extra words leave room for names that were split up ("Bramble Ridge" for "Brambleridge").
        const longest = Math.min(name.length + 2, words.length - from);
        for (let size = 1; size <= longest; size++) {
          const kind = compareWords(words.slice(from, from + size), name);
          if (kind === 'none') continue;
          const start = tokens[from].start;
          const end = tokens[from + size - 1].end;
          candidates.push({ key, kind, line, start, end, matchedText: lineText.slice(start, end).replace(/[.'’]+$/, '') });
        }
      }
    }
  });

  // The same words cannot name two companies: an exact match beats a possible one,
  // and a longer exact match beats a shorter one inside it.
  const exact = candidates.filter((c) => c.kind === 'exact');
  const kept = candidates.filter(
    (c) => !exact.some((e) => e.key !== c.key && overlaps(e, c) && (c.kind === 'possible' || length(e) > length(c))),
  );

  // Keep one match per company: exact first, then the longest wording.
  const best = new Map<string, Candidate>();
  for (const c of kept) {
    const current = best.get(c.key);
    const better =
      !current || (c.kind === current.kind ? length(c) > length(current) : c.kind === 'exact');
    if (better) best.set(c.key, c);
  }
  return [...best.values()].map(({ key, kind, matchedText }) => ({ key, kind, matchedText }));
}

/** A readable company name: the original spelling without a trailing "LLC", "Inc." and so on. */
export function displayName(name: string): string {
  const tokens = tokenize(name);
  return tokens.length === 0 ? name.trim() : name.slice(0, tokens[tokens.length - 1].end).trim();
}
