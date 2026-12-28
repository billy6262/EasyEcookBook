export interface StepPart {
  text: string;
  /** Set when this part names a cooking time that can be timed. */
  seconds?: number;
}

const NUMBER_WORDS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8,
  nine: 9, ten: 10, fifteen: 15, twenty: 20, thirty: 30, "half an": 0.5, "half a": 0.5,
};
const FRACTIONS: Record<string, number> = { "½": 0.5, "¼": 0.25, "¾": 0.75, "⅓": 1 / 3, "⅔": 2 / 3 };

const NUMBER = `(?:\\d+\\s+\\d/\\d|\\d/\\d|\\d*\\s?[½¼¾⅓⅔]|\\d+(?:\\.\\d+)?|${Object.keys(NUMBER_WORDS)
  .sort((a, b) => b.length - a.length)
  .join("|")})`;
const UNIT = "(hours?|hrs?|minutes?|mins?|seconds?|secs?)";
const TIME = new RegExp(
  `(?<![\\w./])(${NUMBER})(?:\\s*(?:-|–|—|to|or)\\s*${NUMBER})?\\s*${UNIT}\\b` +
    `(?:\\s*(?:and\\s+)?(\\d+)\\s*(minutes?|mins?)\\b)?`,
  "gi"
);

const MAX_SECONDS = 12 * 60 * 60;

function toNumber(text: string): number {
  const value = text.toLowerCase().trim();
  if (value in NUMBER_WORDS) return NUMBER_WORDS[value];
  return value
    .replace(/[½¼¾⅓⅔]/, (f) => ` ${FRACTIONS[f]}`)
    .trim()
    .split(/\s+/)
    .reduce((sum, part) => {
      const [top, bottom] = part.split("/").map(Number);
      return sum + (bottom ? top / bottom : top);
    }, 0);
}

function unitSeconds(unit: string): number {
  if (/^h/i.test(unit)) return 3600;
  return /^m/i.test(unit) ? 60 : 1;
}

/** Split a step into text and cooking times. A range like "3 to 5 minutes" uses the shorter time. */
export function splitStepTimes(description: string): StepPart[] {
  const parts: StepPart[] = [];
  let end = 0;
  for (const match of description.matchAll(TIME)) {
    const [text, amount, unit, extraMinutes] = match;
    const seconds = Math.round(
      toNumber(amount) * unitSeconds(unit) + (extraMinutes ? Number(extraMinutes) * 60 : 0)
    );
    if (seconds <= 0 || seconds > MAX_SECONDS) continue;
    if (match.index > end) parts.push({ text: description.slice(end, match.index) });
    parts.push({ text, seconds });
    end = match.index + text.length;
  }
  if (end < description.length) parts.push({ text: description.slice(end) });
  return parts;
}
