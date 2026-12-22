const dollars = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

/** Whole dollars with a real minus sign, for example −$12,000. */
export const money = (amount: number) => `${amount < 0 ? '\u2212' : ''}${dollars.format(Math.abs(amount))}`;

export const plural = (count: number, one: string, many = `${one}s`) =>
  `${count.toLocaleString('en-US')} ${count === 1 ? one : many}`;

export const quoted = (words: string[]) => words.map((word) => `“${word}”`).join(', ');
