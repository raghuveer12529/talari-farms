/** What goes in the square tile on the left of a list card. */

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

/** "03" / "OCT" — dates are stored as UTC midnight. */
export function dateTileParts(d: Date): { day: string; month: string } {
  return { day: String(d.getUTCDate()).padStart(2, '0'), month: MONTHS[d.getUTCMonth()] };
}

/** First letters of the first two words, ignoring dashes and symbols: "Sri Balaji Traders" → "SB". */
export function initialsOf(name: string): string {
  const words = name.split(/\s+/).filter((w) => /\p{L}/u.test(w));
  const letters = words.slice(0, 2).map((w) => w.match(/\p{L}/u)![0].toUpperCase());
  return letters.join('') || '·';
}
