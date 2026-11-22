import { weightedSampleWithoutReplacement } from "./weightedSample";

export const TERMINAL_DIGIT_SELECTION_FACTOR = 1.5;

export interface TerminalDigitSelectionBoost {
  enabled: boolean;
  digits: readonly number[];
}

export const normalizeTerminalDigitSelectionBoost = (value?: TerminalDigitSelectionBoost): TerminalDigitSelectionBoost => ({
  enabled: value?.enabled === true,
  digits: [...new Set((Array.isArray(value?.digits) ? value.digits : [])
    .filter(digit => Number.isInteger(digit) && digit >= 0 && digit <= 9))].sort((a, b) => a - b),
});

export const terminalDigitBoostKey = (value?: TerminalDigitSelectionBoost) =>
  value?.enabled ? value.digits.join(",") : "";

export const terminalDigitSelectionFactor = (number: number, value?: TerminalDigitSelectionBoost) =>
  value?.enabled && value.digits.includes(number % 10) ? TERMINAL_DIGIT_SELECTION_FACTOR : 1;

export const sampleSelectedEndings = (pool: readonly number[], count: number, rng: () => number, value: TerminalDigitSelectionBoost) =>
  weightedSampleWithoutReplacement([...pool], pool.map(number => terminalDigitSelectionFactor(number, value)), count, rng);

export const isActiveTerminalDigitBoost = (value: unknown): value is TerminalDigitSelectionBoost => {
  if (!value || typeof value !== "object") return false;
  const item = value as TerminalDigitSelectionBoost;
  return item.enabled === true && Array.isArray(item.digits) && item.digits.length > 0
    && item.digits.every((digit, index) => Number.isInteger(digit) && digit >= 0 && digit <= 9 && (index === 0 || digit > item.digits[index - 1]));
};

export function terminalDigitBoostTrace(source: string, value: TerminalDigitSelectionBoost, effect: string, generated = true, strength = `${TERMINAL_DIGIT_SELECTION_FACTOR}x `): string {
  const selection = value.digits.join(", ") || "none";
  const status = !value.enabled ? "OFF; no boost applied" : !generated ? "ON; no candidates produced" : !value.digits.length ? "ON; no boost applied" : `ON; ${strength}${effect}`;
  return `[TRACE] ${source} - selected ending-digit boost: ${status}; selected endings [${selection}]. Manual preference, not draw odds.`;
}
