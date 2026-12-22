/** Finds the words that say a company has stopped delivering or paying. */

const TROUBLE_WORDS = (
  'stop-work stop stopped stopping stoppage halt halted halting lien liens default defaulted defaulting ' +
  'forbearance overrun overruns delay delayed delays dispute disputed disputes bankrupt bankruptcy ' +
  'insolvent insolvency vacancy vacant vacate vacated vacating evict evicted eviction abandon abandoned ' +
  'terminate terminated termination breach breached delinquent arrears non-payment nonpayment'
).split(' ');
const TROUBLE_PHRASES = ['walked\\s+off', 'past\\s+due'];

// "Whole word" means no letter, digit or underscore on either side.
const TROUBLE = new RegExp(
  `(?<![\\p{L}\\p{N}_])(?:${[...TROUBLE_PHRASES, ...TROUBLE_WORDS].join('|')})(?![\\p{L}\\p{N}_])`,
  'giu',
);

/** Phrases that contain a trouble word but mean the opposite. A plural "s" is accepted too. */
const HARMLESS = /\b(?:lien\s+(?:waiver|release)|(?:no|without)\s+delay|no\s+dispute)s?\b/gi;

/** Returns each trouble word once, lowercased, in the order it appears. */
export function findTroubleWords(text: string): string[] {
  // The replacement is not a space, so the words around it cannot join into a new phrase.
  const cleaned = text.replace(HARMLESS, ' | ');
  const found = [...cleaned.matchAll(TROUBLE)].map((m) => m[0].toLowerCase().replace(/\s+/g, ' '));
  return [...new Set(found)];
}
